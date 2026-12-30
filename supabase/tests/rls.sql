-- Pruebas de aislamiento y reglas del registro.
-- Corre todo dentro de una transacción y la revierte: no deja datos en la base.
-- Cualquier fallo detiene el script con un mensaje «FALLÓ: ...».
begin;

-- ── Ayudantes ──
create function pg_temp.como(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.sistema() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

create function pg_temp.ok(condicion boolean, mensaje text) returns void language plpgsql as $$
begin if condicion is not true then raise exception 'FALLÓ: %', mensaje; end if; end $$;

create function pg_temp.cuenta(consulta text) returns bigint language plpgsql as $$
declare n bigint; begin execute 'select count(*) from (' || consulta || ') x' into n; return n; end $$;

create function pg_temp.filas(sentencia text) returns bigint language plpgsql as $$
declare n bigint; begin execute sentencia; get diagnostics n = row_count; return n; end $$;

create function pg_temp.falla(sentencia text, mensaje text) returns void language plpgsql as $$
begin
  begin
    execute sentencia;
  exception when others then
    return;
  end;
  raise exception 'FALLÓ (se esperaba un error): %', mensaje;
end $$;

-- Ficha válida de un campista menor; p_cambios reemplaza o agrega columnas (valor = expresión SQL).
create function pg_temp.ficha(p_id uuid, p_iglesia text, p_campamento text, p_tipo text, p_edad int, p_cambios jsonb default '{}')
returns text language sql as $$
  with campos as (
    select * from jsonb_each_text(jsonb_build_object(
      'id', quote_literal(p_id),
      'iglesia_id', format('(select id from public.iglesias where nombre = %L)', p_iglesia),
      'campamento_id', format('(select id from public.campamentos where nombre = %L)', p_campamento),
      'tipo', quote_literal(p_tipo),
      'nombre', quote_literal('Ána'), 'apellido', quote_literal('Pérez'), 'segundo_apellido', quote_literal('Mora'),
      'telefono', quote_literal('8888-1234'), 'telefono_de', quote_literal('Madre'), 'genero', quote_literal('mujer'),
      'fecha_nacimiento', quote_literal((current_date - make_interval(years => p_edad, months => 1))::date),
      'encargado_nombre', quote_literal('María Mora'), 'cedula', quote_literal('1-0234-0567'),
      'padecimientos', 'false', 'alergias', 'false',
      'emergencia1_nombre', quote_literal('María Mora'), 'emergencia1_telefono', quote_literal('88881234'),
      'autoriza_traslado', 'true',
      'retiro1_nombre', quote_literal('José Pérez'), 'retiro1_telefono', quote_literal('87654321')) || p_cambios))
  select format('insert into public.registros (%s) values (%s)',
                string_agg(quote_ident(key), ', ' order by key), string_agg(value, ', ' order by key))
  from campos
$$;

-- ── Usuarios de prueba ──
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'prueba-ala-general@test.invalid'),
  ('00000000-0000-4000-8000-000000000002', 'prueba-ala-c68@test.invalid'),
  ('00000000-0000-4000-8000-000000000003', 'prueba-ase-general@test.invalid'),
  ('00000000-0000-4000-8000-000000000004', 'prueba-admin@test.invalid'),
  ('00000000-0000-4000-8000-000000000005', 'prueba-config@test.invalid'),
  ('00000000-0000-4000-8000-000000000006', 'prueba-enfermeria@test.invalid'),
  ('00000000-0000-4000-8000-000000000007', 'prueba-sinperfil@test.invalid'),
  ('00000000-0000-4000-8000-000000000008', 'prueba-ala-obreros@test.invalid'),
  ('00000000-0000-4000-8000-000000000009', 'prueba-ala-inactivo@test.invalid');

insert into public.perfiles (user_id, usuario, rol, iglesia_id, campamento_id, activo) values
  ('00000000-0000-4000-8000-000000000001', 'prueba.ala.general', 'iglesia_general', (select id from iglesias where nombre = 'Alajuela'), null, true),
  ('00000000-0000-4000-8000-000000000002', 'prueba.ala.c68', 'iglesia_campamento', (select id from iglesias where nombre = 'Alajuela'), (select id from campamentos where nombre = '6-8 años'), true),
  ('00000000-0000-4000-8000-000000000003', 'prueba.ase.general', 'iglesia_general', (select id from iglesias where nombre = 'Aserrí'), null, true),
  ('00000000-0000-4000-8000-000000000004', 'prueba.admin', 'admin', null, null, true),
  ('00000000-0000-4000-8000-000000000005', 'prueba.config', 'admin_config', null, null, true),
  ('00000000-0000-4000-8000-000000000006', 'prueba.enfermeria', 'enfermeria', null, null, true),
  ('00000000-0000-4000-8000-000000000008', 'prueba.ala.obreros', 'iglesia_campamento', (select id from iglesias where nombre = 'Alajuela'), (select id from campamentos where nombre = 'Obreros y pastores'), true),
  ('00000000-0000-4000-8000-000000000009', 'prueba.ala.inactivo', 'iglesia_general', (select id from iglesias where nombre = 'Alajuela'), null, false);

-- ── Datos base (como sistema) ──
-- Fechas cargadas en la migración: se verifican y se quitan para que las edades no dependan del día en que corre la prueba.
select pg_temp.ok((select fecha_inicio = '2027-01-11' and fecha_fin = '2027-01-13' and cuenta = 'c1314' from campamentos where nombre = '13-14 años'), 'fechas y código de cuenta del campamento');
select pg_temp.ok((select fecha_inicio = fecha_fin from campamentos where nombre = '6-8 años'), '6-8 años dura un día');
update public.campamentos set fecha_inicio = null, fecha_fin = null;
select pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000001', 'Alajuela', '6-8 años', 'campista', 7));
select pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000002', 'Alajuela', '9-10 años', 'campista', 9));
select pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000003', 'Aserrí', '6-8 años', 'campista', 8));
insert into public.pagos (iglesia_id, campamento_id, monto) values
  ((select id from iglesias where nombre = 'Alajuela'), (select id from campamentos where nombre = '6-8 años'), 10000);

-- Código de registro: 3 iniciales sin tildes + 6 dígitos.
select pg_temp.ok((select codigo ~ '^APM[0-9]{6}$' from registros where id = '10000000-0000-4000-8000-000000000001'), 'código de registro con iniciales APM');
select pg_temp.ok((select telefono = '88881234' and edad = 7 and estado = 'aprobado' from registros where id = '10000000-0000-4000-8000-000000000001'), 'normaliza teléfono, calcula edad y aprueba edad en rango');
-- Teléfono de menores: hay que indicar de quién es.
select pg_temp.falla(pg_temp.ficha('10000000-0000-4000-8000-0000000000f1', 'Alajuela', '6-8 años', 'campista', 7, '{"telefono_de": "null"}'), 'menor sin indicar de quién es el teléfono');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-0000000000f2', 'Alajuela', '20-25 años', 'campista', 22, '{"telefono_de": "null"}')) = 1, 'mayor de edad no necesita indicar de quién es el teléfono');
-- Encargado legal: solo se exige a menores; la cédula, a todos los campistas.
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-0000000000f3', 'Alajuela', '20-25 años', 'campista', 22, '{"encargado_nombre": "null"}')) = 1, 'mayor de edad no necesita nombre del encargado');
select pg_temp.falla(pg_temp.ficha('10000000-0000-4000-8000-0000000000f4', 'Alajuela', '20-25 años', 'campista', 22, '{"cedula": "null"}'), 'mayor de edad sí necesita su cédula');
select pg_temp.falla(pg_temp.ficha('10000000-0000-4000-8000-0000000000f5', 'Alajuela', '6-8 años', 'campista', 7, '{"encargado_nombre": "null"}'), 'menor sin nombre del encargado');
delete from public.registros where id in ('10000000-0000-4000-8000-0000000000f2', '10000000-0000-4000-8000-0000000000f3');

-- ── Iglesia general (Alajuela) ──
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = 2, 'iglesia general ve solo sus 2 registros');
select pg_temp.ok(pg_temp.cuenta('select * from registros where iglesia_id <> (select id from iglesias where nombre = ''Alajuela'')') = 0, 'iglesia general no ve otras iglesias');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''X'' where id = ''10000000-0000-4000-8000-000000000003''') = 0, 'iglesia general no edita otra iglesia');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''10000000-0000-4000-8000-000000000003''') = 0, 'iglesia general no borra otra iglesia');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Aserrí', '6-8 años', 'campista', 7), 'iglesia general no inserta en otra iglesia');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '13-14 años', 'campista', 13)) = 1, 'iglesia general inserta en cualquier campamento propio');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'staff', 30), 'solo admin registra Staff');
select pg_temp.falla('update registros set iglesia_id = (select id from iglesias where nombre = ''Aserrí'') where id = ''10000000-0000-4000-8000-000000000001''', 'no puede mover un registro a otra iglesia');
select pg_temp.ok(pg_temp.cuenta('select * from pagos') = 0, 'iglesia no ve pagos');
select pg_temp.falla('insert into pagos (iglesia_id, campamento_id, monto) values (1, 1, 5)', 'iglesia no registra pagos');
select pg_temp.ok(pg_temp.filas('update pagos set monto = 1') = 0 and pg_temp.filas('delete from pagos') = 0, 'iglesia no edita ni borra pagos');
select pg_temp.ok(pg_temp.cuenta('select * from perfiles') = 1, 'cada usuario ve solo su perfil');
select pg_temp.ok(pg_temp.filas('update perfiles set rol = ''admin'', iglesia_id = null') = 0, 'no puede ascenderse a admin');
select pg_temp.ok(pg_temp.filas('update costos set monto = 1') = 0, 'iglesia no cambia costos');
select pg_temp.falla('insert into registros_grupales (iglesia_id, campamento_id, cantidad) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''Obreros y pastores''), 3)', 'iglesia general no registra obreros');

-- Advertencia de edad: se guarda, queda pendiente y la iglesia no puede aprobarla.
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000004', 'Alajuela', '6-8 años', 'campista', 12)) = 1, 'guarda campista fuera de rango');
select pg_temp.ok((select estado = 'pendiente_revision' from registros where id = '10000000-0000-4000-8000-000000000004'), 'fuera de rango queda pendiente');
select pg_temp.filas('update registros set estado = ''aprobado'' where id = ''10000000-0000-4000-8000-000000000004''');
select pg_temp.ok((select estado = 'pendiente_revision' from registros where id = '10000000-0000-4000-8000-000000000004'), 'iglesia no puede aprobar advertencias');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'lider', 40)) = 1, 'líder adulto en campamento infantil no genera advertencia');

-- Validaciones del formulario.
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7, '{"cedula": "null"}'), 'campista requiere cédula');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7, '{"retiro1_telefono": "null"}'), 'menor requiere contacto de retiro');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7, '{"padecimientos": "true"}'), 'padecimientos Sí requiere detalle');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7, '{"alergias": "true"}'), 'alergias Sí requiere al menos una');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7, '{"telefono": "''123''"}'), 'teléfono inválido');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', 'Obreros y pastores', 'campista', 40), 'obreros no acepta fichas individuales');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000005', 'Alajuela', '20-25 años', 'campista', 22)) = 1, 'adulto no requiere contacto de retiro');
select pg_temp.ok((select retiro1_telefono is null from registros where id = '10000000-0000-4000-8000-000000000005'), 'adulto no guarda contacto de retiro');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7,
  '{"alergias": "true", "alergias_detalle": "array['' Penicilina '', ''penicilina'', ''Sulfas'']", "limites_actividades": "array[''correr'', '''']"}')) = 1, 'acepta listas de alergias y límites');
select pg_temp.ok((select numero = (select numero from registros where id = '10000000-0000-4000-8000-000000000001') from registros where id = '10000000-0000-4000-8000-000000000001'), 'numero estable');
select pg_temp.filas('update registros set codigo = ''ZZZ000001'', numero = 1 where id = ''10000000-0000-4000-8000-000000000001''');
select pg_temp.ok((select codigo ~ '^APM' from registros where id = '10000000-0000-4000-8000-000000000001'), 'el código no se puede cambiar');

-- ── Iglesia - campamento específico (Alajuela 6-8) ──
select pg_temp.como('00000000-0000-4000-8000-000000000002');
select pg_temp.ok(pg_temp.cuenta('select * from registros where campamento_id <> (select id from campamentos where nombre = ''6-8 años'')') = 0, 'campamento específico no ve otros campamentos');
select pg_temp.ok(pg_temp.cuenta('select * from registros where iglesia_id <> (select id from iglesias where nombre = ''Alajuela'')') = 0, 'campamento específico no ve otras iglesias');
select pg_temp.ok(pg_temp.cuenta('select * from registros where id = ''10000000-0000-4000-8000-000000000001''') = 1, 'campamento específico ve su registro');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '9-10 años', 'campista', 9), 'campamento específico no inserta en otro campamento');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Aserrí', '6-8 años', 'campista', 7), 'campamento específico no inserta en otra iglesia');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''X'' where id = ''10000000-0000-4000-8000-000000000002''') = 0, 'campamento específico no edita otro campamento');
select pg_temp.falla('update registros set campamento_id = (select id from campamentos where nombre = ''9-10 años'') where id = ''10000000-0000-4000-8000-000000000001''', 'campamento específico no mueve registros fuera de su campamento');
select pg_temp.ok(pg_temp.cuenta('select * from v_asistencia') = 1, 'asistencia filtrada por alcance');

-- ── Iglesia Aserrí: nunca ve Alajuela ──
select pg_temp.como('00000000-0000-4000-8000-000000000003');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = 1, 'Aserrí ve solo su registro');
select pg_temp.ok(pg_temp.cuenta('select * from v_registros where iglesia = ''Alajuela''') = 0, 'Aserrí no ve Alajuela en vistas');

-- ── Sin perfil, perfil inactivo y anónimo ──
select pg_temp.como('00000000-0000-4000-8000-000000000007');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = 0, 'usuario sin perfil no ve registros');
select pg_temp.ok(pg_temp.cuenta('select * from iglesias') = 0, 'usuario sin perfil no ve catálogos');
select pg_temp.como('00000000-0000-4000-8000-000000000009');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = 0, 'perfil inactivo no ve registros');
select pg_temp.sistema();
set local role anon;
select pg_temp.falla('select * from registros', 'anónimo no puede leer registros');
select pg_temp.falla('select * from v_registros', 'anónimo no puede leer vistas');
select pg_temp.sistema();

-- ── Enfermería: lee todo, no escribe nada ──
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.cuenta('select * from registros') >= 3, 'enfermería ve todos los registros');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7), 'enfermería no inserta');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''X''') = 0, 'enfermería no edita');
select pg_temp.ok(pg_temp.filas('delete from registros') = 0, 'enfermería no borra');
select pg_temp.ok(pg_temp.cuenta('select * from pagos') = 0, 'enfermería no ve pagos');
select pg_temp.ok(pg_temp.filas('update pagos set monto = 1') = 0 and pg_temp.filas('delete from pagos') = 0, 'enfermería no edita ni borra pagos');
-- Notas de Enfermería: solo Enfermería las escribe y las lee.
select pg_temp.ok(pg_temp.filas('insert into notas_enfermeria (registro_id, nota) values (''10000000-0000-4000-8000-000000000001'', ''  Usó inhalador el sábado.  '')') = 1, 'enfermería agrega una nota');
select pg_temp.ok((select nota = 'Usó inhalador el sábado.' and actualizado_por = '00000000-0000-4000-8000-000000000006' from notas_enfermeria), 'la nota guarda quién la escribió');
select pg_temp.ok(pg_temp.filas('update notas_enfermeria set nota = ''Usó inhalador sábado y domingo.''') = 1, 'enfermería edita la nota');
select pg_temp.falla('insert into notas_enfermeria (registro_id, nota) values (''10000000-0000-4000-8000-000000000002'', '''')', 'no se guarda una nota vacía');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.cuenta('select * from notas_enfermeria') = 0, 'una iglesia no ve notas de enfermería');
select pg_temp.falla('insert into notas_enfermeria (registro_id, nota) values (''10000000-0000-4000-8000-000000000001'', ''x'')', 'una iglesia no escribe notas');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.cuenta('select * from notas_enfermeria') = 0, 'administración no ve notas de enfermería');
select pg_temp.ok(pg_temp.filas('update notas_enfermeria set nota = ''x''') = 0 and pg_temp.filas('delete from notas_enfermeria') = 0, 'administración no edita ni borra notas');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.cuenta('select * from notas_enfermeria') = 1, 'la nota sigue ahí');

-- ── Obreros y pastores: solo cantidad ──
select pg_temp.como('00000000-0000-4000-8000-000000000008');
select pg_temp.ok(pg_temp.filas('insert into registros_grupales (iglesia_id, campamento_id, cantidad) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''Obreros y pastores''), 4)') = 1, 'cuenta de obreros registra cantidad');
select pg_temp.falla('insert into registros_grupales (iglesia_id, campamento_id, cantidad) values ((select id from iglesias where nombre = ''Aserrí''), (select id from campamentos where nombre = ''Obreros y pastores''), 4)', 'cuenta de obreros no registra en otra iglesia');
-- Editar y eliminar cantidades: la cuenta de obreros solo toca las de su iglesia; Enfermería y otras iglesias, ninguna.
select pg_temp.ok(pg_temp.filas('update registros_grupales set cantidad = 6') = 1, 'cuenta de obreros edita su cantidad');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('insert into registros_grupales (iglesia_id, campamento_id, cantidad) values ((select id from iglesias where nombre = ''Aserrí''), (select id from campamentos where nombre = ''Obreros y pastores''), 3)') = 1, 'admin registra cantidad de otra iglesia');
select pg_temp.como('00000000-0000-4000-8000-000000000008');
select pg_temp.ok(pg_temp.cuenta('select * from registros_grupales') = 1, 'cuenta de obreros solo ve la cantidad de su iglesia');
select pg_temp.ok(pg_temp.filas('delete from registros_grupales') = 1, 'cuenta de obreros elimina solo la de su iglesia');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.filas('update registros_grupales set cantidad = 1') = 0 and pg_temp.filas('delete from registros_grupales') = 0, 'enfermería no edita ni elimina cantidades');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('delete from registros_grupales') = 1, 'admin elimina una cantidad');
select pg_temp.como('00000000-0000-4000-8000-000000000008');
select pg_temp.ok(pg_temp.filas('insert into registros_grupales (iglesia_id, campamento_id, cantidad) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''Obreros y pastores''), 4)') = 1, 'se puede volver a registrar');

-- ── Admin 180 ──
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000006', 'Aserrí', '6-8 años', 'staff', 30)) = 1, 'admin registra Staff');
select pg_temp.ok((select costo = 0 and encargado_nombre is null and cedula is null from v_registros where id = '10000000-0000-4000-8000-000000000006'), 'Staff cuesta 0 y no guarda encargado ni cédula');
select pg_temp.ok((select costo = 18850 from v_registros where id = '10000000-0000-4000-8000-000000000001'), 'costo del campista según campamento');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'admin acepta advertencia');
select pg_temp.ok((select estado = 'aprobado' and revisado_por = '00000000-0000-4000-8000-000000000004' from registros where id = '10000000-0000-4000-8000-000000000004'), 'advertencia aceptada queda registrada');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Beatriz'' where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'editar otro dato');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '10000000-0000-4000-8000-000000000004'), 'editar otro dato no reabre la advertencia');
-- Advertencias: devolver a pendiente, reabrir al cambiar la fecha, Enfermería no acepta.
select pg_temp.ok(pg_temp.filas('update registros set estado = ''pendiente_revision'' where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'admin devuelve a pendiente');
select pg_temp.ok((select estado = 'pendiente_revision' and revisado_por is null and revisado_en is null from registros where id = '10000000-0000-4000-8000-000000000004'), 'al devolver se borra quién la aceptó');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''10000000-0000-4000-8000-000000000004''') = 0, 'enfermería no acepta advertencias');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'admin la acepta de nuevo');
select pg_temp.ok(pg_temp.filas('update registros set fecha_nacimiento = fecha_nacimiento - 1 where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'cambiar la fecha de nacimiento');
select pg_temp.ok((select estado = 'pendiente_revision' and revisado_por is null from registros where id = '10000000-0000-4000-8000-000000000004'), 'cambiar la fecha reabre la advertencia');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''10000000-0000-4000-8000-000000000004''') = 1, 'admin la acepta otra vez');
select pg_temp.ok(pg_temp.filas('insert into pagos (iglesia_id, campamento_id, monto, detalle) values ((select id from iglesias where nombre = ''Aserrí''), (select id from campamentos where nombre = ''6-8 años''), 5000, ''Depósito'')') = 1, 'admin registra pago');
select pg_temp.ok((select saldo = 18850 - 5000 and pagado = 5000 and staff = 1 from v_finanzas where iglesia = 'Aserrí' and campamento = '6-8 años'), 'saldo = costo total - pagos');
select pg_temp.ok(pg_temp.filas('insert into pagos (iglesia_id, campamento_id, detalle) values ((select id from iglesias where nombre = ''Aserrí''), (select id from campamentos where nombre = ''6-8 años''), ''Comprobante pendiente'')') = 1, 'pago sin monto, con detalle');
select pg_temp.falla('insert into pagos (iglesia_id, campamento_id, detalle) values (1, 1, ''  '')', 'pago sin monto ni detalle');
select pg_temp.ok(pg_temp.filas('update pagos set monto = 3000 where detalle = ''Comprobante pendiente''') = 1, 'admin completa el monto de un pago');
select pg_temp.ok((select pagado = 8000 from v_finanzas where iglesia = 'Aserrí' and campamento = '6-8 años'), 'el monto corregido suma');
select pg_temp.falla('update pagos set monto = null, detalle = null where detalle = ''Comprobante pendiente''', 'editar no deja un pago vacío');
select pg_temp.ok(pg_temp.filas('delete from pagos where detalle = ''Comprobante pendiente''') = 1, 'admin elimina un pago');
select pg_temp.ok((select saldo = 18850 - 5000 and pagado = 5000 from v_finanzas where iglesia = 'Aserrí' and campamento = '6-8 años'), 'un pago sin monto no cambia el saldo');
select pg_temp.ok((select total_sin_staff = 1 and total_general = 2 from v_asistencia where iglesia = 'Aserrí' and campamento = '6-8 años'), 'asistencia separa Staff');
select pg_temp.ok((select cantidad_grupal = 4 and total_general = 4 and costo_total = 0 from v_asistencia where iglesia = 'Alajuela' and campamento = 'Obreros y pastores'), 'obreros suma cantidad con costo 0');
select pg_temp.ok(pg_temp.filas('update costos set monto = 1') = 0, 'Admin 180 no cambia configuración');

-- ── Admin Configuración ──
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update costos set monto = 20000 where tipo = ''campista'' and campamento_id = (select id from campamentos where nombre = ''6-8 años'')') = 1, 'Admin Configuración cambia costos');
select pg_temp.falla('update costos set monto = 5 where tipo = ''staff''', 'Staff no puede tener costo');
select pg_temp.ok(pg_temp.filas('insert into iglesias (nombre) values (''Iglesia de prueba'')') = 1, 'Admin Configuración agrega iglesia');

-- ── Documentos en Storage ──
select pg_temp.como('00000000-0000-4000-8000-000000000002');
select pg_temp.ok(pg_temp.filas('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000001/permiso-firmado.pdf'')') = 1, 'sube documento de su registro');
select pg_temp.falla('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000003/permiso-firmado.pdf'')', 'no sube documento a registro de otra iglesia');
select pg_temp.falla('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000001/../otro.pdf'')', 'rechaza rutas fuera del formato');
select pg_temp.ok(pg_temp.filas('update registros set permiso_path = ''10000000-0000-4000-8000-000000000001/permiso-firmado.pdf'' where id = ''10000000-0000-4000-8000-000000000001''') = 1, 'enlaza documento al registro');
select pg_temp.falla('update registros set cedula_foto_path = ''10000000-0000-4000-8000-000000000003/cedula-x.jpg'' where id = ''10000000-0000-4000-8000-000000000001''', 'no enlaza documentos de otro registro');
select pg_temp.falla('update registros set cedula_foto_path = ''10000000-0000-4000-8000-000000000001/cedula-nunca-subida.jpg'' where id = ''10000000-0000-4000-8000-000000000001''', 'no enlaza un documento que no se subió');
select pg_temp.ok(pg_temp.filas('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000001/cedula-borrar.jpg'')') = 1, 'sube un segundo documento');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Ana María'' where id = ''10000000-0000-4000-8000-000000000001''') = 1, 'editar otros datos no revalida documentos');
select pg_temp.como('00000000-0000-4000-8000-000000000003');
select pg_temp.ok(pg_temp.cuenta('select * from storage.objects where bucket_id = ''documentos''') = 0, 'otra iglesia no ve el documento');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.cuenta('select * from storage.objects where bucket_id = ''documentos''') = 2, 'enfermería ve los documentos');
select pg_temp.falla('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000001/cedula-x.jpg'')', 'enfermería no sube documentos');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''%/cedula-borrar.jpg''') = 0, 'enfermería no borra documentos');
select pg_temp.como('00000000-0000-4000-8000-000000000003');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''%/cedula-borrar.jpg''') = 0, 'otra iglesia no borra documentos');
select pg_temp.como('00000000-0000-4000-8000-000000000002');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''%/cedula-borrar.jpg''') = 1, 'su iglesia borra el documento');

-- ── Recálculo de edades al cambiar el rango o la fecha de un campamento ──
select pg_temp.sistema();
select pg_temp.filas(pg_temp.ficha('10000000-0000-4000-8000-000000000020', 'Barva', '9-10 años', 'campista', 10));
select pg_temp.ok((select estado = 'aprobado' from registros where id = '10000000-0000-4000-8000-000000000020'), 'base: 10 años en 9-10 aprobado');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
update campamentos set edad_max = 9 where nombre = '9-10 años';
select pg_temp.sistema();
select pg_temp.ok((select estado = 'pendiente_revision' from registros where id = '10000000-0000-4000-8000-000000000020'), 'al achicar el rango queda pendiente');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
update registros set estado = 'aprobado' where id = '10000000-0000-4000-8000-000000000020';
select pg_temp.como('00000000-0000-4000-8000-000000000005');
update campamentos set fecha_inicio = current_date + 1, fecha_fin = current_date + 3 where nombre = '9-10 años';
select pg_temp.sistema();
select pg_temp.ok((select estado = 'aprobado' and revisado_por is not null from registros where id = '10000000-0000-4000-8000-000000000020'), 'aceptado por admin sigue aceptado si la edad no cambia');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
update campamentos set edad_max = 10 where nombre = '9-10 años';
select pg_temp.sistema();
select pg_temp.ok((select estado = 'aprobado' from registros where id = '10000000-0000-4000-8000-000000000020'), 'al ampliar el rango vuelve a estar en rango');
select pg_temp.ok((select edad = 9 from registros where id = '10000000-0000-4000-8000-000000000020')
  or (select edad = 10 from registros where id = '10000000-0000-4000-8000-000000000020'), 'la edad se recalcula con la fecha de inicio');
select pg_temp.falla('update campamentos set fecha_fin = ''2020-01-01'' where nombre = ''9-10 años''', 'la fecha de fin no puede ser anterior al inicio');

-- ── Cuentas desde Configuración ──
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.falla('select * from crear_cuentas(''[{"usuario":"x.general","rol":"admin"}]'')', 'Admin 180 no crea cuentas');
select pg_temp.falla('select restablecer_contrasena(''prueba.ala.general'')', 'Admin 180 no restablece contraseñas');
select pg_temp.falla('select documentos_guardados()', 'Admin 180 no lista los documentos para borrar');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.falla('select * from crear_cuentas(''[{"usuario":"x.general","rol":"admin"}]'')', 'iglesia no crea cuentas');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
create temp table nuevas as
  select * from crear_cuentas(jsonb_build_array(
    jsonb_build_object('usuario', 'Prueba.Barva.C0608', 'rol', 'iglesia_campamento',
      'iglesia_id', (select id from iglesias where nombre = 'Barva'), 'campamento_id', (select id from campamentos where nombre = '6-8 años')),
    jsonb_build_object('usuario', 'prueba.barva.general', 'rol', 'iglesia_general', 'iglesia_id', (select id from iglesias where nombre = 'Barva'))));
select pg_temp.ok((select count(*) = 2 and bool_and(contrasena ~ '^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){3}$') and count(distinct contrasena) = 2 from nuevas), 'crea cuentas con contraseñas aleatorias');
select pg_temp.sistema();
select pg_temp.ok((select u.encrypted_password like '$2a$10$%' and u.encrypted_password = extensions.crypt(n.contrasena, u.encrypted_password)
                   from nuevas n join auth.users u on u.email = n.usuario || '@usuarios.registro180.invalid' where n.usuario = 'prueba.barva.c0608'), 'guarda solo el hash bcrypt');
select pg_temp.ok((select rol = 'iglesia_campamento' and activo from perfiles where usuario = 'prueba.barva.c0608'), 'crea el perfil con su alcance');
select pg_temp.ok((select count(*) = 1 from auth.identities i join auth.users u on u.id = i.user_id where u.email = 'prueba.barva.general@usuarios.registro180.invalid'), 'crea la identidad de inicio de sesión');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.falla('select * from crear_cuentas(''[{"usuario":"prueba.barva.general","rol":"iglesia_general","iglesia_id":1}]'')', 'no repite usuarios');
select pg_temp.falla('select * from crear_cuentas(''[{"usuario":"prueba.sin.iglesia","rol":"iglesia_general"}]'')', 'valida el alcance del rol');
select pg_temp.falla('select * from crear_cuentas(''[{"usuario":"mal usuario!","rol":"admin"}]'')', 'valida el formato del usuario');
select pg_temp.sistema();
select pg_temp.ok(not exists (select 1 from perfiles where usuario = 'prueba.sin.iglesia') and not exists (select 1 from auth.users where email like 'prueba.sin.iglesia@%'), 'un error no deja cuentas a medias');
insert into auth.sessions (user_id) select user_id from perfiles where usuario = 'prueba.barva.general';
select pg_temp.como('00000000-0000-4000-8000-000000000005');
create temp table nueva_clave as select restablecer_contrasena('prueba.barva.general') as clave;
select pg_temp.sistema();
select pg_temp.ok((select u.encrypted_password = extensions.crypt(c.clave, u.encrypted_password) and c.clave <> n.contrasena
                   from nueva_clave c, nuevas n, auth.users u where n.usuario = 'prueba.barva.general' and u.email = n.usuario || '@usuarios.registro180.invalid'), 'restablece la contraseña');
select pg_temp.ok(not exists (select 1 from auth.sessions s join perfiles p on p.user_id = s.user_id where p.usuario = 'prueba.barva.general'), 'cierra las sesiones abiertas');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update perfiles set activo = false where usuario = ''prueba.barva.general''') = 1, 'Admin Configuración desactiva una cuenta');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('update perfiles set activo = true where usuario = ''prueba.barva.general''') = 0, 'Admin 180 no reactiva cuentas');

-- ── Cierre de temporada: documentos ──
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok((select count(*) from documentos_guardados()) = 1, 'lista los documentos guardados');
select pg_temp.sistema();
delete from storage.objects where name = '10000000-0000-4000-8000-000000000001/permiso-firmado.pdf';
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(desenlazar_documentos_borrados() >= 1, 'desenlaza las rutas sin archivo');
select pg_temp.sistema();
insert into storage.objects (bucket_id, name) values ('documentos', '99999999-0000-4000-8000-000000000000/permiso-suelto.pdf');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''99999999-%''') = 0, 'Admin 180 no borra archivos sueltos');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.cuenta('select * from storage.objects where name like ''99999999-%''') = 0, 'una iglesia no ve archivos sueltos');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''99999999-%''') = 1, 'Admin Configuración borra archivos sueltos');
select pg_temp.ok((select permiso_path is null from registros where id = '10000000-0000-4000-8000-000000000001'), 'el registro vuelve a marcar que falta el permiso');

-- ── Cupos y lista de espera ──
select pg_temp.sistema();
update public.campamentos set cupo = 1 where nombre = '11-12 años';
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000001', 'Alajuela', '11-12 años', 'campista', 11)) = 1, 'primer registro entra en el cupo');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '20000000-0000-4000-8000-000000000001'), 'dentro del cupo queda aprobado');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'al ocuparse el último cupo la inscripción se cierra sola');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '11-12 años', 'campista', 11), 'llena y cerrada: la iglesia no agrega');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '13-14 años'), 'los demás campamentos no se cierran');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update campamentos set inscripcion_abierta = true where nombre = ''11-12 años''') = 1, 'Admin Configuración reabre un campamento lleno');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000002', 'Alajuela', '11-12 años', 'campista', 11)) = 1, 'con el cupo lleno igual se guarda');
select pg_temp.ok((select estado = 'en_espera' from registros where id = '20000000-0000-4000-8000-000000000002'), 'con el cupo lleno queda en lista de espera');
select pg_temp.ok((select disponibles = 0 and ocupados = 1 and en_espera is null from cupos() where campamento_id = (select id from campamentos where nombre = '11-12 años')), 'la iglesia ve el cupo disponible, no la lista de espera');
select pg_temp.ok((select cupo is null and disponibles is null from cupos() where campamento_id = (select id from campamentos where nombre = '9-10 años')), 'sin cupo no hay límite');
select pg_temp.ok(not exists (select 1 from cupos() where campamento_id = (select id from campamentos where nombre = 'Obreros y pastores')), 'obreros no maneja cupo');
select pg_temp.filas('update registros set estado = ''aprobado'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select estado = 'en_espera' from registros where id = '20000000-0000-4000-8000-000000000002'), 'la iglesia no saca a nadie de la lista de espera');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Carla'', fecha_nacimiento = fecha_nacimiento - 3 where id = ''20000000-0000-4000-8000-000000000002''') = 1, 'la iglesia edita un registro en espera');
select pg_temp.ok((select estado = 'en_espera' from registros where id = '20000000-0000-4000-8000-000000000002'), 'editar no lo saca de la lista de espera');
select pg_temp.ok((select campistas_hombre + campistas_mujer = 1 from v_asistencia where iglesia = 'Alajuela' and campamento = '11-12 años'), 'asistencia no cuenta la lista de espera');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000003', 'Alajuela', '11-12 años', 'lider', 30)) = 1, 'los líderes también cuentan para el cupo');
select pg_temp.ok((select estado = 'en_espera' from registros where id = '20000000-0000-4000-8000-000000000003'), 'los líderes también cuentan para el cupo (estado)');
select pg_temp.ok((select  inscripcion_abierta from campamentos where nombre = '11-12 años'), 'reabierta: la lista de espera no la vuelve a cerrar');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok((select en_espera = 2 from cupos() where campamento_id = (select id from campamentos where nombre = '11-12 años')), 'la administración ve cuántos esperan');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000004', 'Aserrí', '11-12 años', 'staff', 30)) = 1, 'Staff no ocupa cupo');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '20000000-0000-4000-8000-000000000004'), 'Staff no ocupa cupo (estado)');
select pg_temp.ok((select  inscripcion_abierta from campamentos where nombre = '11-12 años'), 'Staff no cierra la inscripción');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''20000000-0000-4000-8000-000000000002''') = 1, 'la administración acepta a alguien de la lista de espera');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '20000000-0000-4000-8000-000000000002'), 'aceptado queda en el campamento aunque pase del cupo');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'aceptar a alguien con el cupo lleno la cierra de nuevo');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''rechazado'' where id = ''20000000-0000-4000-8000-000000000003''') = 1, 'la administración no acepta a alguien');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000005', 'Aserrí', '11-12 años', 'campista', 12)) = 1, 'la administración puede registrar con el cupo lleno');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '20000000-0000-4000-8000-000000000005'), 'la administración puede registrar con el cupo lleno (estado)');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000007', 'Aserrí', '11-12 años', 'campista', 15)) = 1, 'admin registra fuera de rango');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''en_espera'' where id = ''20000000-0000-4000-8000-000000000007''') = 1, 'admin pasa un registro a lista de espera');
select pg_temp.ok(pg_temp.filas('update registros set estado = ''aprobado'' where id = ''20000000-0000-4000-8000-000000000007''') = 1, 'al aceptarlo, la edad fuera de rango sigue pendiente');
select pg_temp.ok((select estado = 'pendiente_revision' from registros where id = '20000000-0000-4000-8000-000000000007'), 'al aceptarlo, la edad fuera de rango sigue pendiente (estado)');
select pg_temp.ok(pg_temp.filas('update campamentos set cupo = 50 where nombre = ''11-12 años''') = 0, 'Admin 180 no cambia cupos');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update campamentos set inscripcion_abierta = true where nombre = ''11-12 años''') = 1, 'se reabre para seguir probando la espera');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.filas('update registros set estado = ''aprobado'', revisado_por = ''00000000-0000-4000-8000-000000000001'' where id = ''20000000-0000-4000-8000-000000000003''');
select pg_temp.ok((select estado = 'rechazado' and revisado_por is null from registros where id = '20000000-0000-4000-8000-000000000003'), 'la iglesia no cambia un no aceptado ni falsifica quién revisó');
select pg_temp.ok(pg_temp.filas('update registros set campamento_id = (select id from campamentos where nombre = ''13-14 años''), tipo = ''lider'' where id = ''20000000-0000-4000-8000-000000000003''') = 1, 'pasarlo a un campamento con espacio lo deja entrar');
select pg_temp.ok((select estado = 'aprobado' from registros where id = '20000000-0000-4000-8000-000000000003'), 'pasarlo a un campamento con espacio lo deja entrar (estado)');
select pg_temp.ok(pg_temp.filas('update registros set campamento_id = (select id from campamentos where nombre = ''11-12 años'') where id = ''20000000-0000-4000-8000-000000000003''') = 1, 'pasarlo a un campamento lleno lo manda a lista de espera');
select pg_temp.ok((select estado = 'en_espera' from registros where id = '20000000-0000-4000-8000-000000000003'), 'pasarlo a un campamento lleno lo manda a lista de espera (estado)');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.filas('update campamentos set cupo = 500 where nombre = ''11-12 años''');
select pg_temp.ok((select  inscripcion_abierta from campamentos where nombre = '11-12 años'), 'con espacio sigue abierta');
select pg_temp.filas('update campamentos set cupo = 1 where nombre = ''11-12 años''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'bajar el cupo a los inscritos la cierra');
select pg_temp.filas('update campamentos set cupo = 500 where nombre = ''11-12 años''');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'subir el cupo la reabre sola');
select pg_temp.filas('update campamentos set cupo = (select count(*) from registros r where r.campamento_id = campamentos.id and r.tipo <> ''staff'' and r.estado in (''aprobado'', ''pendiente_revision'')) where nombre = ''11-12 años''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'cupo igual a los inscritos: cerrada');
select pg_temp.filas('update registros set estado = ''en_espera'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'pasar a alguien a la espera la reabre');
select pg_temp.filas('update registros set estado = ''aprobado'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'al volver a entrar se cierra');
select pg_temp.filas('update registros set tipo = ''staff'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'pasar a Staff libera el lugar y la reabre');
select pg_temp.filas('update registros set tipo = ''lider'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'al dejar Staff se cierra');
select pg_temp.filas('update registros set campamento_id = (select id from campamentos where nombre = ''13-14 años'') where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'irse a otro campamento la reabre');
select pg_temp.filas('update registros set campamento_id = (select id from campamentos where nombre = ''11-12 años'') where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'al regresar se cierra');
select pg_temp.filas('update registros set nombre = ''Dora'' where id = ''20000000-0000-4000-8000-000000000002''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'corregir datos no la reabre');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000002''') = 1, 'la administración elimina a alguien');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'eliminar a alguien la reabre sola');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000008', 'Alajuela', '11-12 años', 'campista', 11)) = 1, 'reabierta sola: la iglesia agrega');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'y se cierra otra vez al llenarse');
select pg_temp.sistema();
update campamentos set fecha_inicio = privado.hoy_cr() - 1, fecha_fin = null where nombre = '11-12 años';
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000008''') = 0, 'llena, después del inicio: la iglesia no elimina');
select pg_temp.sistema();
update campamentos set fecha_inicio = privado.hoy_cr(), fecha_fin = null where nombre = '11-12 años';
select pg_temp.como('00000000-0000-4000-8000-000000000008');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000008''') = 0, 'llena: otra cuenta no elimina registros ajenos');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000008''') = 1, 'cerrada por cupo lleno: la iglesia elimina a los suyos');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'la baja de la iglesia la reabre sola');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha('20000000-0000-4000-8000-000000000008', 'Alajuela', '11-12 años', 'campista', 11)) = 1, 'y otra persona ocupa el lugar');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.filas('update campamentos set inscripcion_abierta = true where nombre = ''11-12 años''');
select pg_temp.filas('update campamentos set inscripcion_abierta = false where nombre = ''11-12 años''');
select pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000008''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'cerrada a mano: eliminar no la reabre');
select pg_temp.filas('update campamentos set cupo = 500 where nombre = ''11-12 años''');
select pg_temp.ok((select not inscripcion_abierta from campamentos where nombre = '11-12 años'), 'cerrada a mano: subir el cupo no la reabre');
select pg_temp.filas('update campamentos set inscripcion_abierta = true where nombre = ''11-12 años''');
select pg_temp.filas('update campamentos set cupo = 1 where nombre = ''11-12 años''');
select pg_temp.filas('update campamentos set cupo = null where nombre = ''11-12 años''');
select pg_temp.ok((select inscripcion_abierta from campamentos where nombre = '11-12 años'), 'quitar el cupo reabre la que se cerró sola');
select pg_temp.ok(pg_temp.filas('update campamentos set cupo = null where nombre = ''11-12 años''') = 1, 'Admin Configuración cambia el cupo');
select pg_temp.filas('update campamentos set inscripcion_abierta = true where nombre = ''11-12 años''');

-- ── Cierre manual de la inscripción ──
select pg_temp.ok(pg_temp.filas('update campamentos set inscripcion_abierta = false where nombre in (''11-12 años'', ''Obreros y pastores'')') = 2, 'Admin Configuración cierra la inscripción');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '11-12 años', 'campista', 11), 'cerrada: la iglesia no agrega');
select pg_temp.sistema();
update campamentos set fecha_inicio = null, fecha_fin = null where nombre = '11-12 años';
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Z'' where id = ''20000000-0000-4000-8000-000000000001''') = 0, 'cerrada sin fecha de inicio: la iglesia no modifica');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000001''') = 0, 'cerrada: la iglesia no elimina');
select pg_temp.falla('update registros set campamento_id = (select id from campamentos where nombre = ''11-12 años'') where id = ''10000000-0000-4000-8000-000000000002''', 'cerrada: no se mueve nadie a ese campamento');
select pg_temp.ok(pg_temp.cuenta('select * from registros where id = ''20000000-0000-4000-8000-000000000001''') = 1, 'cerrada: la iglesia sigue viendo sus registros');
select pg_temp.sistema();
update campamentos set fecha_inicio = privado.hoy_cr() - 1 where nombre = '11-12 años';
insert into storage.objects (bucket_id, name) values ('documentos', '20000000-0000-4000-8000-000000000001/permiso-cerrada.pdf');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Z'' where id = ''20000000-0000-4000-8000-000000000001''') = 0, 'cerrada: después del inicio la iglesia no corrige');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''%/permiso-cerrada.pdf''') = 0, 'cerrada: después del inicio no cambia documentos');
select pg_temp.sistema();
update campamentos set fecha_inicio = privado.hoy_cr() where nombre = '11-12 años';
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('update registros set apellido = ''Corregido'', telefono = ''8777-0000'' where id = ''20000000-0000-4000-8000-000000000001''') = 1, 'cerrada: el día de inicio la iglesia todavía corrige');
select pg_temp.ok(pg_temp.filas('delete from storage.objects where name like ''%/permiso-cerrada.pdf''') = 1, 'cerrada: hasta el inicio cambia documentos');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '11-12 años', 'campista', 11), 'cerrada con fecha: la iglesia no agrega');
select pg_temp.ok(pg_temp.filas('delete from registros where id = ''20000000-0000-4000-8000-000000000001''') = 0, 'cerrada con fecha: la iglesia no elimina');
select pg_temp.falla('update registros set campamento_id = (select id from campamentos where nombre = ''11-12 años'') where id = ''10000000-0000-4000-8000-000000000002''', 'cerrada con fecha: nadie entra desde otro campamento');
select pg_temp.falla('update registros set campamento_id = (select id from campamentos where nombre = ''13-14 años'') where id = ''20000000-0000-4000-8000-000000000001''', 'cerrada con fecha: nadie sale a otro campamento');
select pg_temp.falla('update registros set iglesia_id = (select id from iglesias where nombre = ''Aserrí'') where id = ''20000000-0000-4000-8000-000000000001''', 'cerrada con fecha: no lo pasa a otra iglesia');
select pg_temp.ok(pg_temp.filas(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '9-10 años', 'campista', 9)) = 1, 'los demás campamentos siguen abiertos');
select pg_temp.como('00000000-0000-4000-8000-000000000008');
select pg_temp.ok(pg_temp.filas('update registros_grupales set cantidad = 9') = 0, 'cerrada: obreros no cambia la cantidad');
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Admin'' where id = ''20000000-0000-4000-8000-000000000001''') = 1, 'cerrada: la administración sí modifica');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update campamentos set inscripcion_abierta = true') >= 2, 'se vuelve a abrir');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''Abierta'' where id = ''20000000-0000-4000-8000-000000000001''') = 1, 'abierta de nuevo: la iglesia modifica');

-- ── Segunda foto de cédula ──
select pg_temp.ok(pg_temp.filas('update registros set cedula_foto2_path = ''20000000-0000-4000-8000-000000000001/cedula-reverso.jpg'' where id = ''20000000-0000-4000-8000-000000000001''') = 1, 'guarda la segunda foto de cédula');
select pg_temp.falla('update registros set cedula_foto2_path = ''20000000-0000-4000-8000-000000000002/cedula-x.jpg'' where id = ''20000000-0000-4000-8000-000000000001''', 'la segunda foto va en la carpeta del registro');

-- ── Director de campamento (solo lectura de su campamento) ──
select pg_temp.sistema();
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000010', 'prueba-director@test.invalid'),
  ('00000000-0000-4000-8000-000000000011', 'prueba-director-todos@test.invalid');
insert into public.perfiles (user_id, usuario, rol, iglesia_id, campamento_id) values
  ('00000000-0000-4000-8000-000000000010', 'prueba.director.c0608', 'director', null, (select id from campamentos where nombre = '6-8 años')),
  ('00000000-0000-4000-8000-000000000011', 'prueba.director', 'director', null, null);
select pg_temp.falla('insert into public.perfiles (user_id, usuario, rol, iglesia_id) values (''00000000-0000-4000-8000-000000000007'', ''prueba.dir.mal'', ''director'', 1)', 'un director no tiene iglesia');
create temp table conteo as select c.nombre as campamento, count(*) as n from registros r join campamentos c on c.id = r.campamento_id group by c.nombre;
grant select on conteo to authenticated;
insert into storage.objects (bucket_id, name) values ('documentos', '10000000-0000-4000-8000-000000000003/cedula-dir.jpg'),
  ('documentos', '10000000-0000-4000-8000-000000000002/cedula-dir.jpg');
select pg_temp.como('00000000-0000-4000-8000-000000000010');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = (select n from conteo where campamento = '6-8 años') and (select n from conteo where campamento = '6-8 años') >= 3, 'director ve todos los registros de su campamento, de todas las iglesias');
select pg_temp.ok(pg_temp.cuenta('select * from registros r join campamentos c on c.id = r.campamento_id where c.nombre <> ''6-8 años''') = 0, 'director no ve otros campamentos');
select pg_temp.falla(pg_temp.ficha(gen_random_uuid(), 'Alajuela', '6-8 años', 'campista', 7), 'director no inserta');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''X''') = 0 and pg_temp.filas('delete from registros') = 0, 'director no edita ni borra');
select pg_temp.ok(pg_temp.cuenta('select * from storage.objects where name like ''%cedula-dir.jpg''') = 1, 'director ve los documentos de su campamento');
select pg_temp.falla('insert into storage.objects (bucket_id, name) values (''documentos'', ''10000000-0000-4000-8000-000000000003/permiso-dir.pdf'')', 'director no sube documentos');
select pg_temp.ok(pg_temp.cuenta('select * from notas_enfermeria') = 0 and pg_temp.cuenta('select * from pagos') = 0, 'director no ve notas de enfermería ni pagos');
select pg_temp.ok(pg_temp.cuenta('select * from v_asistencia where campamento <> ''6-8 años''') = 0, 'director: la asistencia es solo de su campamento');
select pg_temp.como('00000000-0000-4000-8000-000000000011');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = (select sum(n) from conteo), 'director sin campamento ve todos');

-- ── Metas de campistas ──
select pg_temp.como('00000000-0000-4000-8000-000000000004');
select pg_temp.ok(pg_temp.filas('insert into metas (iglesia_id, campamento_id, meta) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''6-8 años''), 20)') = 1, 'Admin 180 pone una meta');
select pg_temp.ok((select actualizado_por = '00000000-0000-4000-8000-000000000004' from metas), 'la meta guarda quién la puso');
select pg_temp.falla('insert into metas (iglesia_id, campamento_id, meta) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''Obreros y pastores''), 5)', 'obreros no lleva meta');
select pg_temp.falla('insert into metas (iglesia_id, campamento_id, meta) values (1, 1, -1)', 'meta no negativa');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.filas('update metas set meta = 25') = 1, 'Admin Configuración cambia una meta');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.cuenta('select * from metas') = 0, 'una iglesia no ve metas');
select pg_temp.falla('insert into metas (iglesia_id, campamento_id, meta) values ((select id from iglesias where nombre = ''Alajuela''), (select id from campamentos where nombre = ''9-10 años''), 5)', 'una iglesia no pone metas');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.cuenta('select * from metas') = 0 and pg_temp.filas('delete from metas') = 0, 'enfermería no ve ni borra metas');
select pg_temp.como('00000000-0000-4000-8000-000000000010');
select pg_temp.ok(pg_temp.cuenta('select * from metas') = 0, 'director no ve metas');

-- ── Admin Enfermería: rol de turnos ──
select pg_temp.sistema();
update campamentos set fecha_inicio = '2027-01-18', fecha_fin = '2027-01-18' where nombre = '6-8 años';
insert into auth.users (id, email) values ('00000000-0000-4000-8000-000000000012', 'prueba-enfadmin@test.invalid');
insert into public.perfiles (user_id, usuario, rol) values ('00000000-0000-4000-8000-000000000012', 'prueba.enfadmin', 'enfermeria_admin');
select pg_temp.falla('insert into public.perfiles (user_id, usuario, rol, iglesia_id) values (''00000000-0000-4000-8000-000000000007'', ''prueba.enf.mal'', ''enfermeria_admin'', 1)', 'Admin Enfermería no tiene iglesia');
create temp table notas_total as select count(*) as n from notas_enfermeria;
grant select on notas_total to authenticated;
select pg_temp.como('00000000-0000-4000-8000-000000000012');
select pg_temp.ok(pg_temp.cuenta('select * from registros') = (select sum(n) from conteo), 'Admin Enfermería ve los registros como Enfermería');
select pg_temp.ok(pg_temp.cuenta('select * from notas_enfermeria') = (select n from notas_total), 'Admin Enfermería ve las notas');
select pg_temp.ok(pg_temp.filas('update registros set nombre = ''X''') = 0 and pg_temp.filas('delete from registros') = 0 and pg_temp.cuenta('select * from pagos') = 0, 'Admin Enfermería no edita registros ni ve pagos');
select pg_temp.ok(pg_temp.filas('insert into personal_enfermeria (id, nombre, puesto) values (''30000000-0000-4000-8000-000000000001'', ''  Ana   Mora '', '' '')') = 1, 'agrega personal');
select pg_temp.ok((select nombre = 'Ana Mora' and puesto is null from personal_enfermeria), 'limpia los datos del personal');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''ana mora'')', 'no repite personal');
select pg_temp.ok(pg_temp.filas('update personal_enfermeria set telefono = ''8888-12 34''') = 1, 'guarda el teléfono');
select pg_temp.ok((select telefono = '88881234' from personal_enfermeria), 'guarda el teléfono limpio');
select pg_temp.falla('update personal_enfermeria set telefono = ''123''', 'el teléfono lleva 8 dígitos');
select pg_temp.ok(pg_temp.filas('insert into personal_enfermeria (id, nombre) values (''30000000-0000-4000-8000-000000000002'', ''Bea Solo Otro'')') = 1, 'agrega a otra persona');
select pg_temp.ok(pg_temp.filas('insert into horarios_enfermeria (campamento_id, fecha, turno, inicio, fin) values (null, null, ''am'', ''06:30'', ''13:00''), ((select id from campamentos where nombre = ''6-8 años''), null, ''am'', ''08:00'', ''13:00''), ((select id from campamentos where nombre = ''9-10 años''), ''2027-01-16'', ''pm'', ''13:00'', ''19:00'')') = 3, 'horario general, de campamento y de un día');
select pg_temp.falla('insert into horarios_enfermeria (turno, inicio, fin) values (''am'', ''06:00'', ''12:00'')', 'un solo horario general por turno');
select pg_temp.ok(pg_temp.filas('insert into horarios_enfermeria (campamento_id, fecha, turno, inicio, fin) values (null, null, ''am'', ''06:15'', ''13:00'') on conflict (campamento_id, fecha, turno) do update set inicio = excluded.inicio') = 1, 'cambia el horario general ya guardado');
select pg_temp.falla('insert into horarios_enfermeria (turno, inicio, fin) values (''pm'', ''15:00'', ''14:00'')', 'la salida va después de la entrada');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''  '')', 'el personal lleva nombre');
select pg_temp.ok(pg_temp.filas('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) values ((select id from campamentos where nombre = ''6-8 años''), (select fecha_inicio from campamentos where nombre = ''6-8 años''), ''am'', ''30000000-0000-4000-8000-000000000001'')') = 1, 'asigna un turno');
select pg_temp.ok(pg_temp.filas('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) values ((select id from campamentos where nombre = ''6-8 años''), (select fecha_inicio from campamentos where nombre = ''6-8 años''), ''pm'', ''30000000-0000-4000-8000-000000000001'')') = 1, 'asigna el otro turno');
select pg_temp.falla('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) values ((select id from campamentos where nombre = ''6-8 años''), (select fecha_inicio from campamentos where nombre = ''6-8 años''), ''am'', ''30000000-0000-4000-8000-000000000001'')', 'no repite la asignación');
select pg_temp.falla('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) values ((select id from campamentos where nombre = ''6-8 años''), (select fecha_inicio from campamentos where nombre = ''6-8 años''), ''noche'', ''30000000-0000-4000-8000-000000000001'')', 'solo AM y PM');
select pg_temp.falla('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) values ((select id from campamentos where nombre = ''6-8 años''), (select fecha_inicio from campamentos where nombre = ''6-8 años'') - 1, ''am'', ''30000000-0000-4000-8000-000000000001'')', 'solo días del campamento');
select pg_temp.ok(pg_temp.filas('insert into rol_enfermeria_versiones (numero, contenido) values (1, ''x'')') = 1, 'guarda la versión del PDF');
select pg_temp.ok(pg_temp.filas('update rol_enfermeria_versiones set contenido = ''y''') = 0, 'las versiones no se cambian');
select pg_temp.como('00000000-0000-4000-8000-000000000006');
select pg_temp.ok(pg_temp.cuenta('select * from personal_enfermeria') = 2 and pg_temp.cuenta('select * from horarios_enfermeria') = 3 and pg_temp.cuenta('select * from turnos_enfermeria') = 2 and pg_temp.cuenta('select * from rol_enfermeria_versiones') = 1, 'Enfermería consulta el rol de turnos');
select pg_temp.ok(pg_temp.filas('update personal_enfermeria set nombre = ''X''') = 0 and pg_temp.filas('delete from personal_enfermeria') = 0 and pg_temp.filas('delete from turnos_enfermeria') = 0 and pg_temp.filas('update turnos_enfermeria set turno = ''am''') = 0, 'Enfermería no cambia el rol de turnos');
select pg_temp.falla('insert into turnos_enfermeria (campamento_id, fecha, turno, personal_id) select campamento_id, fecha + 1, turno, personal_id from turnos_enfermeria', 'Enfermería no asigna turnos');
select pg_temp.falla('insert into rol_enfermeria_versiones (numero, contenido) values (2, ''x'')', 'Enfermería no crea versiones');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''Otra'')', 'Enfermería no agrega personal');
select pg_temp.falla('insert into horarios_enfermeria (turno, inicio, fin) values (''am'', ''06:00'', ''12:00'')', 'Enfermería no cambia horarios');
select pg_temp.ok(pg_temp.filas('update personal_enfermeria set telefono = null') = 0 and pg_temp.filas('delete from turnos_enfermeria') = 0 and pg_temp.filas('delete from horarios_enfermeria') = 0, 'Enfermería no cambia el rol');
select pg_temp.como('00000000-0000-4000-8000-000000000001');
select pg_temp.ok(pg_temp.cuenta('select * from personal_enfermeria') = 0 and pg_temp.cuenta('select * from turnos_enfermeria') = 0 and pg_temp.cuenta('select * from rol_enfermeria_versiones') = 0 and pg_temp.cuenta('select * from horarios_enfermeria') = 0, 'una iglesia no ve el rol de turnos');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''Otra'')', 'una iglesia no agrega personal');
select pg_temp.como('00000000-0000-4000-8000-000000000005');
select pg_temp.ok(pg_temp.cuenta('select * from personal_enfermeria') = 2 and pg_temp.cuenta('select * from turnos_enfermeria') = 2 and pg_temp.cuenta('select * from horarios_enfermeria') = 3 and pg_temp.cuenta('select * from rol_enfermeria_versiones') = 1, 'la administración consulta el rol de turnos');
select pg_temp.falla('insert into horarios_enfermeria (turno, inicio, fin) values (''am'', ''06:00'', ''12:00'')', 'Admin Configuración no cambia horarios');
select pg_temp.ok(pg_temp.filas('update personal_enfermeria set telefono = null') = 0 and pg_temp.filas('delete from turnos_enfermeria') = 0 and pg_temp.filas('delete from horarios_enfermeria') = 0, 'Admin Configuración no cambia el rol');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''Otra'')', 'Admin Configuración no agrega personal');
select pg_temp.como('00000000-0000-4000-8000-000000000010');
select pg_temp.ok((select count(*) = 1 and bool_and(nombre = 'Ana Mora' and telefono = '88881234') from personal_enfermeria), 'el director ve solo a quien tiene turno en su campamento');
select pg_temp.ok(pg_temp.cuenta('select * from turnos_enfermeria') = 2 and pg_temp.cuenta('select * from horarios_enfermeria') = 2 and pg_temp.cuenta('select * from rol_enfermeria_versiones') = 0, 'el director ve los turnos y horarios de su campamento');
select pg_temp.falla('insert into horarios_enfermeria (turno, inicio, fin) values (''am'', ''06:00'', ''12:00'')', 'un director no cambia horarios');
select pg_temp.ok(pg_temp.filas('update personal_enfermeria set telefono = null') = 0 and pg_temp.filas('delete from turnos_enfermeria') = 0 and pg_temp.filas('delete from horarios_enfermeria') = 0, 'un director no cambia el rol');
select pg_temp.falla('insert into personal_enfermeria (nombre) values (''Otra'')', 'un director no agrega personal');
select pg_temp.sistema();
update perfiles set campamento_id = (select id from campamentos where nombre = '9-10 años') where user_id = '00000000-0000-4000-8000-000000000010';
select pg_temp.como('00000000-0000-4000-8000-000000000010');
select pg_temp.ok(pg_temp.cuenta('select * from personal_enfermeria') = 0 and pg_temp.cuenta('select * from turnos_enfermeria') = 0, 'el director de otro campamento no ve esos turnos ni teléfonos');
select pg_temp.como('00000000-0000-4000-8000-000000000012');
select pg_temp.ok(pg_temp.filas('delete from personal_enfermeria') = 2, 'elimina personal');
select pg_temp.ok(pg_temp.cuenta('select * from turnos_enfermeria') = 0, 'al eliminar a alguien se quitan sus turnos');

select pg_temp.sistema();
select 'TODAS LAS PRUEBAS PASARON' as resultado;
rollback;
