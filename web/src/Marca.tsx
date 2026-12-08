/** Logo «180» pintado con el color del texto (se usa el PNG como máscara), para tenerlo en blanco o en rojo. */
export function Logo180({ className = '', titulo }: { className?: string; titulo?: string }) {
  return <span className={'logo180 ' + className} role={titulo ? 'img' : undefined} aria-label={titulo} aria-hidden={titulo ? undefined : true} />;
}

/** Logo con «Compañerismo AVANCE», como en la isla de navegación. */
export function Marca({ href }: { href?: string }) {
  const contenido = <><Logo180 /><span className="marca-separador" /><span className="marca-texto"><small>Compañerismo</small><strong>AVANCE</strong></span></>;
  return href ? <a className="marca-180" href={href} aria-label="Inicio">{contenido}</a> : <span className="marca-180">{contenido}</span>;
}
