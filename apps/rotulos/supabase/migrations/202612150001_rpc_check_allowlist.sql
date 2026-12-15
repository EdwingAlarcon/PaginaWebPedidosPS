-- Segunda barrera para las funciones security definer (pentest 2026-12-14).
-- Se saltan RLS y hoy solo las protege el guardia db_pre_request. Si esa
-- configuracion se perdiera, cualquier cuenta de Microsoft podria usarlas.
-- Agrega la comprobacion al inicio de cada una sin reescribir su logica.
-- Idempotente y todo o nada: si una no se puede modificar, no cambia ninguna.
do $migracion$
declare
  f record;
  original text;
  nueva text;
begin
  for f in
    select p.oid, p.proname, p.prosrc
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('save_order', 'update_order', 'merge_customers', 'reserve_order_number')
  loop
    continue when f.prosrc ilike '%is_allowed_user%';
    original := pg_get_functiondef(f.oid);
    nueva := regexp_replace(
      original,
      '(\r?\nbegin[ \t]*\r?\n)',
      E'\\1  if not public.is_allowed_user() then\n    raise exception ''not_allowed'' using errcode = ''42501'';\n  end if;\n',
      'i'
    );
    if nueva = original then
      raise exception 'No se pudo proteger %', f.proname;
    end if;
    execute nueva;
  end loop;
end;
$migracion$;

-- Es una funcion de trigger: nadie necesita llamarla directamente.
revoke execute on function public.apply_stock_movement() from public, anon, authenticated;

-- Comprobacion: las cuatro deben salir en true.
select proname, prosrc ilike '%is_allowed_user%' as protegida
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('save_order', 'update_order', 'merge_customers', 'reserve_order_number');
