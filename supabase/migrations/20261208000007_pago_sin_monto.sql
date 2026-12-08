-- El monto del pago es opcional (decisión de la administración): se puede anotar un pago
-- solo con su detalle (por ejemplo, «comprobante pendiente») y completar el monto después.
-- Un pago vacío no sirve de nada: debe tener monto o detalle. Los pagos sin monto no suman.
alter table public.pagos alter column monto drop not null;
alter table public.pagos add constraint pagos_monto_o_detalle
  check (monto is not null or nullif(btrim(detalle), '') is not null);
