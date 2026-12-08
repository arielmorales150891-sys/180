"""Genera las cuentas de coordinadores para Supabase Auth.

Lee la hoja «Usuarios» del Excel original SOLO para saber qué cuenta corresponde a qué
iglesia y campamento (las contraseñas de esa hoja se ignoran). Produce:
  - un .sql con los usuarios (contraseñas solo como hash bcrypt) y sus perfiles;
  - un .xlsx privado con usuario y contraseña nueva, para entregar a cada coordinador.
Ninguno de los dos archivos debe subirse al repositorio.

Uso: python3 scripts/crear-cuentas.py Registro_180.xlsx salida.sql cuentas.xlsx
     python3 scripts/crear-cuentas.py --prueba salida.sql cuentas.xlsx   (una sola cuenta de prueba)
"""
import secrets
import sys
import unicodedata

import bcrypt
import openpyxl

DOMINIO = 'usuarios.registro180.invalid'  # dominio reservado: nunca recibe correos
CAMPAMENTOS = {'6-8 años': 'c0608', '9-10 años': 'c0910', '11-12 años': 'c1112', '13-14 años': 'c1314',
               '15-16 años': 'c1516', '17-19 años': 'c1719', '20-25 años': 'c2025', 'Obreros y pastores': 'obreros'}
ALFABETO = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'  # sin 0/O, 1/l/I


def slug(texto):
    texto = unicodedata.normalize('NFD', texto)
    return ''.join(c for c in texto if c.isalnum() and ord(c) < 128).lower()


def contrasena():
    return '-'.join(''.join(secrets.choice(ALFABETO) for _ in range(4)) for _ in range(4))


def cuentas_desde_excel(ruta):
    libro = openpyxl.load_workbook(ruta, read_only=True, data_only=True)
    iglesias = [f[0] for f in libro['Iglesias'].iter_rows(values_only=True) if f[0]]
    cuentas, vistas = [], set()
    for iglesia, tipo, campamento, usuario, *_ in libro['Usuarios'].iter_rows(min_row=2, values_only=True):
        if iglesia in iglesias and tipo == 'GENERAL':
            cuentas.append((usuario, 'iglesia_general', iglesia, None))
        elif iglesia in iglesias and tipo == 'CAMPAMENTO' and campamento in CAMPAMENTOS:
            cuentas.append((usuario, 'iglesia_campamento', iglesia, campamento))
        else:
            continue
        vistas.add(iglesia)
    # Iglesias sin cuentas en la hoja: mismo patrón de usuario.
    for iglesia in iglesias:
        if iglesia not in vistas:
            base = slug(iglesia)
            cuentas.append((base + '.general', 'iglesia_general', iglesia, None))
            cuentas += [(base + '.' + c, 'iglesia_campamento', iglesia, n) for n, c in CAMPAMENTOS.items()]
    cuentas += [('admin180', 'admin', None, None), ('admin180.config', 'admin_config', None, None),
                ('enfermeria180', 'enfermeria', None, None)]
    usuarios = [c[0] for c in cuentas]
    assert len(usuarios) == len(set(usuarios)), 'usuarios repetidos'
    return cuentas


def lit(valor):
    return 'null' if valor is None else "'" + str(valor).replace("'", "''") + "'"


INSERTAR = f"""
with nuevas (usuario, hash, rol, iglesia, campamento) as (values
{{valores}}
), u as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
    raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    n.usuario || '@{DOMINIO}', n.hash, now(), '{{"provider":"email","providers":["email"]}}',
    jsonb_build_object('usuario', n.usuario), now(), now(), '', '', '', ''
  from nuevas n
  returning id, email
), i as (
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
  select gen_random_uuid(), u.id, u.id::text, 'email', jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now()
  from u
)
insert into public.perfiles (user_id, usuario, rol, iglesia_id, campamento_id)
select u.id, n.usuario, n.rol::public.rol_usuario, g.id, c.id
from u join nuevas n on u.email = n.usuario || '@{DOMINIO}'
left join public.iglesias g on g.nombre = n.iglesia
left join public.campamentos c on c.nombre = n.campamento;
"""


def generar(cuentas, ruta_sql, ruta_xlsx, lote=100):
    filas, valores = [], []
    for usuario, rol, iglesia, campamento in cuentas:
        clave = contrasena()
        # GoTrue usa bcrypt $2a$ (mismo algoritmo que $2b$ para claves cortas).
        hash_ = '$2a$' + bcrypt.hashpw(clave.encode(), bcrypt.gensalt(10)).decode()[4:]
        valores.append(f'({lit(usuario)},{lit(hash_)},{lit(rol)},{lit(iglesia)},{lit(campamento)})')
        filas.append((iglesia or 'Administración', campamento or ('Todos' if rol != 'enfermeria' else 'Todos (solo lectura)'),
                      rol, usuario, clave))
    # Un bloque por lote, separados por «-- lote», cada uno se puede aplicar por separado.
    bloques = [INSERTAR.replace('{valores}', ',\n'.join(valores[i:i + lote])) for i in range(0, len(valores), lote)]
    open(ruta_sql, 'w', encoding='utf-8').write('\n-- lote\n'.join(bloques))

    libro = openpyxl.Workbook()
    hoja = libro.active
    hoja.title = 'Cuentas'
    hoja.append(['Iglesia', 'Campamento', 'Rol', 'Usuario', 'Contraseña'])
    nombres_rol = {'iglesia_general': 'Iglesia general', 'iglesia_campamento': 'Iglesia - campamento',
                   'admin': 'Admin 180', 'admin_config': 'Admin Configuración', 'enfermeria': 'Enfermería'}
    for iglesia, campamento, rol, usuario, clave in filas:
        hoja.append([iglesia, campamento, nombres_rol[rol], usuario, clave])
    for col, ancho in zip('ABCDE', (18, 22, 22, 26, 22)):
        hoja.column_dimensions[col].width = ancho
    hoja.freeze_panes = 'A2'
    hoja.auto_filter.ref = hoja.dimensions
    libro.save(ruta_xlsx)
    return len(filas)


if __name__ == '__main__':
    origen, ruta_sql, ruta_xlsx = sys.argv[1:4]
    lista = [('prueba.login', 'enfermeria', None, None)] if origen == '--prueba' else cuentas_desde_excel(origen)
    print(generar(lista, ruta_sql, ruta_xlsx), 'cuentas generadas')
