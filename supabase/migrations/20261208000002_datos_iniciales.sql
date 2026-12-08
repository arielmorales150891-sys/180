-- Catálogos iniciales: 33 iglesias, campamentos con rango de edad y costos (colones).

insert into public.iglesias (nombre) values
  ('Agua Caliente'), ('Alajuela'), ('Aserrí'), ('Barranca'), ('Bataan'), ('Barva'), ('Buenos Aires'),
  ('Calle Fallas'), ('Cañas'), ('Ciudad Quesada'), ('Escazú'), ('Golfito'), ('Gravilias'), ('Guadalupe'),
  ('Guápiles'), ('La Aurora'), ('León XIII'), ('Liberia'), ('Loto'), ('Palmar Norte'), ('Pavas'),
  ('Pérez Zeledón'), ('Quepos'), ('San Miguel'), ('San Rafael'), ('San Ramón'), ('San Sebastián'),
  ('Santa Cruz'), ('Santo Domingo'), ('Sierpe'), ('Tres Ríos'), ('Ujarrás'), ('Zetillal');

insert into public.campamentos (nombre, edad_min, edad_max, es_grupal, tipos_permitidos, orden) values
  ('6-8 años',   6,  8,  false, '{campista,lider,staff}', 1),
  ('9-10 años',  9,  10, false, '{campista,lider,staff}', 2),
  ('11-12 años', 11, 12, false, '{campista,lider,staff}', 3),
  ('13-14 años', 13, 14, false, '{campista,lider,staff}', 4),
  ('15-16 años', 15, 16, false, '{campista,lider,staff}', 5),
  ('17-19 años', 17, 19, false, '{campista,lider,staff}', 6),
  ('20-25 años', 20, 25, false, '{campista,lider,staff}', 7),
  ('Obreros y pastores', null, null, true, '{}', 8);

-- Campista y Líder pagan el costo del campamento; Staff siempre 0.
insert into public.costos (campamento_id, tipo, monto)
select c.id, t.tipo, case when t.tipo = 'staff' then 0 else v.monto end
from (values ('6-8 años', 18850), ('9-10 años', 27950), ('11-12 años', 42700), ('13-14 años', 42700),
             ('15-16 años', 42700), ('17-19 años', 39300), ('20-25 años', 39300), ('Obreros y pastores', 0)) v(nombre, monto)
join public.campamentos c on c.nombre = v.nombre
cross join (values ('campista'::public.tipo_registro), ('lider'), ('staff')) t(tipo);
