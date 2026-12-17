#!/usr/bin/env bash
# Lab 5b: timed restore of a hosted staging dump into a separate, empty
# hosted project, checked against staging with the Lab 5 queries.
#
# Run it yourself in a terminal: it asks for both database passwords with
# hidden prompts and passes them to psql by environment variable only.
# Staging is only ever read, in read-only transactions.
#
# The clock runs from the first restore statement until every check matches.
# If a check fails, fix it and run again with CHECK_ONLY=1: same clock.
#
# Usage: hosted-restore.sh <dump-dir> <evidence-dir> <restore-ref> <restore-pooler-host>
set -euo pipefail
umask 077  # the working copies of the dump hold password hashes

D=$(cd "${1:?dump dir}" && pwd); OUT=${2:?evidence dir}
DST_REF=${3:?restore project ref}; DST_HOST=${4:?restore session pooler host}
HERE=$(cd "$(dirname "$0")" && pwd)
SRC_REF=kbvdwgqbfrrfhwdqrgyw
SRC_HOST=${SRC_HOST:-aws-1-us-east-2.pooler.supabase.com}
SRC_PORT=${SRC_PORT:-5432}; DST_PORT=${DST_PORT:-5432}
SRC_USER=${SRC_USER:-postgres.$SRC_REF}; DST_USER=${DST_USER:-postgres.$DST_REF}
IMAGE=public.ecr.aws/supabase/postgres:17.12.0.000
export PGSSLMODE=${PGSSLMODE:-require}

[ "$DST_REF" != "$SRC_REF" ] || { echo "Refusing: the restore target is staging." >&2; exit 1; }

now() { perl -MTime::HiRes=time -e 'printf "%.3f\n", time'; }
secs() { perl -e 'printf "%.1f\n", $ARGV[1] - $ARGV[0]' "$1" "$2"; }
stamp() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { echo "$(stamp)  $*" | tee -a "$OUT/restore-log.txt"; }
# VERBOSITY=terse keeps row contents out of error messages.
pg() { docker run --rm -i -e PGPASSWORD -e PGSSLMODE -v "$D:/dump:ro" --entrypoint psql "$IMAGE" \
       -X -v ON_ERROR_STOP=1 -v VERBOSITY=terse -AtqF $'\t' "$@"; }
src() { (echo 'begin read only;'; cat; echo 'commit;') | PGPASSWORD=$SRC_PW pg -h "$SRC_HOST" -p "$SRC_PORT" -U "$SRC_USER" -d postgres; }
dst() { PGPASSWORD=$DST_PW pg -h "$DST_HOST" -p "$DST_PORT" -U "$DST_USER" -d postgres "$@"; }

if [ -z "${SRC_PW:-}" ]; then read -rsp "STAGING database password: " SRC_PW; echo; fi
if [ -z "${DST_PW:-}" ]; then read -rsp "RESTORE project database password: " DST_PW; echo; fi

mkdir -p "$OUT"
log "Staging server: $(echo 'show server_version;' | src)"
log "Restore server: $(echo 'show server_version;' | dst)"

if [ -z "${CHECK_ONLY:-}" ]; then
  N=$(echo "select count(*) from pg_tables where schemaname in ('public', 'private');" | dst)
  [ "$N" = 0 ] || { log "Refusing: the restore project already has $N table(s) in public/private"; exit 1; }

  src < "$HERE/counts-hosted.sql" > "$OUT/counts-staging.tsv"
  src < "$HERE/checksums.sql" > "$OUT/checksums-staging.tsv"
  src < "$HERE/structure.sql" > "$OUT/structure-staging.tsv"
  log "Staging read (before the clock): $(wc -l < "$OUT/counts-staging.tsv" | tr -d ' ') tables listed"

  # The default grants of a new project would be added to every restored
  # table; staging's own defaults are set again at the end of schema.sql.
  cat > "$D/prepare.sql" <<'SQL'
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
SQL
  # The sign-up trigger sits on auth.users, which the schema dump leaves out.
  grep '^CREATE OR REPLACE TRIGGER "on_auth_user_created"' "$D/auth-schema.sql" > "$D/auth-trigger.sql"

  # Only the platform may grant this parameter; a new project sets its own.
  grep -v '^GRANT SET ON PARAMETER' "$D/roles.sql" > "$D/roles-restore.sql"
  # Empty COPY blocks load nothing, but fail if the two projects' platform
  # versions name a column differently. The row counts still cover the tables.
  perl -0pe 's/^COPY [^\n]* FROM stdin;\n\\\.\n//mg' "$D/data.sql" > "$D/data-restore.sql"

  now > "$D/clock-start"
  log "CLOCK START: restore begins (one transaction: all or nothing)"
  if ! dst --single-transaction -f /dump/roles-restore.sql -f /dump/prepare.sql -f /dump/schema.sql \
       -f /dump/data-restore.sql -f /dump/auth-trigger.sql > /dev/null 2> "$D/restore-stderr.txt"; then
    log "Restore FAILED and rolled back; the error is in the dump folder (restore-stderr.txt)"; exit 1
  fi
  log "Restore finished: $(secs "$(cat "$D/clock-start")" "$(now)") s"
fi

dst < "$HERE/counts-hosted.sql" > "$OUT/counts-restored.tsv"
dst < "$HERE/checksums.sql" > "$OUT/checksums-restored.tsv"
dst < "$HERE/structure.sql" > "$OUT/structure-restored.tsv"
T_CHECKED=$(now)

# Must match: every table whose rows are in the dump. Anything else belongs to
# the platform (its own migration lists and so on) and is listed, not judged.
grep -oE '^COPY "[a-z0-9_]+"\."[a-z0-9_]+"' "$D/data.sql" | sed -E 's/^COPY //; s/"//g' | sort > "$D/dumped-tables"
join -t $'\t' -a1 -a2 -e MISSING -o 0,1.2,2.2 \
  <(awk -F'\t' '{print $1"."$2"\t"$3}' "$OUT/counts-staging.tsv" | sort) \
  <(awk -F'\t' '{print $1"."$2"\t"$3}' "$OUT/counts-restored.tsv" | sort) \
  | awk -F'\t' 'BEGIN {OFS="\t"} NR == FNR {d[$1] = 1; next}
      FNR == 1 {print "table", "staging", "restored", "in_dump", "match"}
      {print $1, $2, $3, (($1 in d) ? "yes" : "no"), ($2 == $3 ? "yes" : "NO")}' "$D/dumped-tables" - \
  > "$OUT/counts-compared.tsv"

FAIL=0
tables() { awk -F'\t' '$1 == "public" || $1 == "private"' "$1" | wc -l | tr -d ' '; }
A=$(tables "$OUT/counts-staging.tsv"); B=$(tables "$OUT/counts-restored.tsv")
log "Table count (public + private): staging $A, restored $B"; [ "$A" = "$B" ] || FAIL=1
T=$(awk -F'\t' '$4 == "yes"' "$OUT/counts-compared.tsv" | wc -l | tr -d ' ')
M=$(awk -F'\t' '$4 == "yes" && $5 == "yes" && $2 ~ /^[0-9]+$/' "$OUT/counts-compared.tsv" | wc -l | tr -d ' ')
log "Row counts: $M of $T dumped tables match"; [ "$M" = "$T" ] || FAIL=1
log "Not in the dump (platform tables): $(awk -F'\t' '$4 == "no" && $5 == "NO"' "$OUT/counts-compared.tsv" | wc -l | tr -d ' ') differ, $(awk -F'\t' '$4 == "no" && $5 == "yes"' "$OUT/counts-compared.tsv" | wc -l | tr -d ' ') the same (counts-compared.tsv)"
for K in checksums structure; do
  if diff "$OUT/$K-staging.tsv" "$OUT/$K-restored.tsv" > "$D/$K.diff"; then
    log "$K: all $(wc -l < "$OUT/$K-staging.tsv" | tr -d ' ') identical"
  else FAIL=1; log "$K: DIFFER"; tee -a "$OUT/restore-log.txt" < "$D/$K.diff"; fi
done
for K in rls policy trigger function grant; do
  log "  $K: staging $(grep -c "^$K" "$OUT/structure-staging.tsv"), restored $(grep -c "^$K" "$OUT/structure-restored.tsv")"
done

E=$(secs "$(cat "$D/clock-start")" "$T_CHECKED")
[ "$FAIL" = 0 ] || { log "CHECKS DO NOT MATCH YET; clock still running at $E s"; exit 1; }
log "CLOCK STOP: every check matches, $E s from the start of the restore"
AGE=$(perl -MTime::Piece -e '$s = Time::Piece->strptime($ARGV[0], "%Y-%m-%dT%H:%M:%SZ")->epoch; printf "%.2f", ($ARGV[1] - $s) / 3600' \
  "$(awk '/^export started/ {print $3}' "$D/export-times.txt")" "$(cat "$D/clock-start")")
log "Dump age when the restore began: $AGE h (RPO 24 h); restore time against the 4 h RTO: $E s"
