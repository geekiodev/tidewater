-- counts.sql for a hosted project, where `postgres` is not a superuser: the
-- same exact counts, with "unreadable" for tables it may not select from.
-- Output: schema<TAB>table<TAB>rows, sorted.
select n.nspname, c.relname,
       case when has_schema_privilege(n.oid, 'USAGE') and has_table_privilege(c.oid, 'SELECT')
            then (xpath('/row/n/text()',
                  query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
            else 'unreadable' end
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
  and n.nspname not like 'pg_temp%'
order by 1, 2;
