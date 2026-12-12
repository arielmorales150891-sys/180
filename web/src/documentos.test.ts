import { describe, expect, it } from 'vitest';
import { esImagen, extension, medidasReducidas, revisarArchivo, rutaNueva, tamano, tipoDeArchivo } from './documentos';

const ID = '10000000-0000-4000-8000-000000000001';
// Mismo patrón que privado.registro_de_documento en la base de datos.
const RUTA_VALIDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(permiso|cedula)-[A-Za-z0-9._-]{1,120}$/;

describe('documentos', () => {
  it('reconoce el tipo por extensión o por tipo de contenido', () => {
    expect(tipoDeArchivo('Permiso.PDF', '')).toEqual({ ext: 'pdf', tipo: 'application/pdf' });
    expect(tipoDeArchivo('foto.jpeg', 'image/jpeg')).toEqual({ ext: 'jpg', tipo: 'image/jpeg' });
    expect(tipoDeArchivo('IMG_0001', 'image/heic')).toEqual({ ext: 'heic', tipo: 'image/heic' });
    expect(tipoDeArchivo('carta.docx', '')?.ext).toBe('docx');
    expect(tipoDeArchivo('virus.exe', 'application/x-msdownload')).toBeNull();
    expect(tipoDeArchivo('pagina.html', 'text/html')).toBeNull();
    expect(extension('a.b.PNG ')).toBe('png');
  });

  it('rechaza archivos vacíos, enormes o de otro tipo', () => {
    expect(revisarArchivo({ name: 'p.pdf', type: 'application/pdf', size: 2_000 })).toBeNull();
    expect(revisarArchivo({ name: 'p.pdf', type: 'application/pdf', size: 0 })).toMatch(/vacío/);
    expect(revisarArchivo({ name: 'p.pdf', type: 'application/pdf', size: 11 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(revisarArchivo({ name: 'p.zip', type: 'application/zip', size: 10 })).toMatch(/tipo/);
    // Las fotos se reducen antes de subir: una de 15 MB se acepta, un PDF de 15 MB no.
    expect(revisarArchivo({ name: 'f.jpg', type: 'image/jpeg', size: 15 * 1024 * 1024 })).toBeNull();
    expect(revisarArchivo({ name: 'f.heic', type: 'image/heic', size: 15 * 1024 * 1024 })).toMatch(/10 MB/);
    expect(revisarArchivo({ name: 'f.jpg', type: 'image/jpeg', size: 41 * 1024 * 1024 })).toMatch(/10 MB/);
  });

  it('arma rutas que la base de datos acepta', () => {
    for (const clase of ['permiso', 'cedula', 'cedula2'] as const)
      for (const ext of ['jpg', 'pdf', 'docx', 'heic']) expect(rutaNueva(ID, clase, ext)).toMatch(RUTA_VALIDA);
    // La segunda foto de cédula va en la misma carpeta y con el mismo prefijo que la primera.
    expect(rutaNueva(ID, 'cedula2', 'jpg')).toMatch(new RegExp(`^${ID}/cedula-`));
    expect(rutaNueva(ID, 'permiso', 'pdf', 1)).not.toBe(rutaNueva(ID, 'permiso', 'pdf', 2));
  });

  it('reduce fotos grandes sin deformarlas ni agrandar las pequeñas', () => {
    expect(medidasReducidas(4032, 3024)).toEqual({ ancho: 2000, alto: 1500 });
    expect(medidasReducidas(3024, 4032)).toEqual({ ancho: 1500, alto: 2000 });
    expect(medidasReducidas(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });

  it('muestra tamaños y detecta imágenes', () => {
    expect(tamano(512)).toBe('1 KB');
    expect(tamano(2.5 * 1024 * 1024)).toBe('2,5 MB');
    expect(esImagen('x/cedula-1.jpg')).toBe(true);
    expect(esImagen('image/png')).toBe(true);
    expect(esImagen('x/permiso-1.pdf')).toBe(false);
  });
});
