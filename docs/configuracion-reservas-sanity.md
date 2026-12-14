# Configuracion de Reservas en Sanity

Esta guia explica como configurar los detalles de sesiones, dias habiles, festivos y zonas horarias desde Sanity Studio.

## Acceso a Sanity Studio

1. Ir a `https://tu-dominio.com/studio` o `http://localhost:3000/studio` en desarrollo
2. Iniciar sesion con tu cuenta de Sanity

---

## 1. Agenda de canalización

En Studio abre **Sesiones** y elige el documento existente de canalización. La agenda, los feriados y las vacaciones se publican desde ese mismo documento (`sessionConfig`).

### Bloquear solo unas horas

1. En **Horarios** o **Feriados y vacaciones**, busca **Bloquear horas de una fecha**. Ambas pestañas muestran la misma lista.
2. Añade una **Franja bloqueada**. Por ejemplo, selecciona el lunes 14 de diciembre de 2026 y marca **Desde** las 15:00 (3 p. m.) **Hasta** las 17:00 (5 p. m.), en hora de Colombia. El fin debe ser posterior al inicio y del mismo día.
3. Si también necesitas cerrar otra franja, añade otra entrada con la misma fecha. Pulsa **Publicar**.
4. Para reabrir una franja, elimina únicamente esa entrada y vuelve a publicar. Se respetan las reservas existentes y los demás bloqueos.

Se oculta cualquier sesión que coincida en parte o por completo con la franja. Por ejemplo, se oculta una de 14:00 a 15:30. Se mantienen los turnos habituales que terminan a las 15:00 o empiezan a las 17:00, si están libres. Si no queda ningún turno, la fecha aparece deshabilitada. El siguiente lunes conserva su horario habitual.

### Bloquear o desbloquear un día completo

1. Abre **Horarios** o **Feriados y vacaciones** y busca **Bloquear el día completo**.
2. Añade un feriado y elige la fecha según la hora de Colombia. Puedes cambiar el nombre propuesto. Deja **Se repite cada año** desactivado para un cierre puntual.
3. Para cerrar varios días sueltos, añade una entrada por fecha. Pulsa **Publicar** para aplicar los cambios.
4. Para reabrir uno, localiza su fecha completa, elimina solo esa entrada desde su menú y publica. Se ofrecerán las franjas permitidas por el horario habitual, las reservas y los demás bloqueos.

En **Horario habitual · se repite cada semana**, quitar las franjas de un día de la semana afecta a todas sus apariciones. Si encuentras un día semanal vacío y desconoces el motivo, confirma con Aleyda qué franjas deben volver antes de editarlo.

Si ya cerraste todo el día y quieres bloquear solo unas horas, añade las franjas, quita el cierre de día completo y publica ambos cambios juntos. Revisa también que la fecha no esté dentro de unas vacaciones.

Los bloqueos afectan a las nuevas reservas de canalización. Las citas confirmadas se conservan y los pagos que ya están en captura o reportados mantienen su protección. Puedes revisar las citas en [Administración → Sesiones](/admin/bookings).

#### Fechas Bloqueadas

Para periodos especificos donde no se aceptan reservas (vacaciones, retiros, cursos intensivos, etc.)

| Campo | Descripcion | Ejemplo |
|-------|-------------|---------|
| **Fecha Inicio** | Primer dia bloqueado | 2026-02-10 |
| **Fecha Fin** | Ultimo dia bloqueado | 2026-02-15 |
| **Motivo** | Razon del bloqueo | Retiro de meditacion |

**Ejemplo de configuracion:**

```
Fecha Inicio: 2026-02-10
Fecha Fin: 2026-02-15
Motivo: Retiro de meditacion en Villa de Leyva

Fecha Inicio: 2026-12-20
Fecha Fin: 2026-01-05
Motivo: Vacaciones de fin de ano
```

#### Husos Horarios Disponibles

Zonas horarias que los usuarios pueden seleccionar para ver los horarios en su hora local.

| Campo | Descripcion | Ejemplo |
|-------|-------------|---------|
| **Etiqueta** | Nombre visible | Colombia |
| **Identificador IANA** | Codigo de zona | America/Bogota |
| **Diferencia con Colombia (horas)** | Offset | 0 |
| **Es la zona por defecto** | Zona inicial | Si |

**Configuracion recomendada:**

| Etiqueta | Identificador IANA | Diferencia (horas) | Por defecto |
|----------|-------------------|-------------------|-------------|
| Colombia | America/Bogota | 0 | Si |
| Mexico | America/Mexico_City | -1 | No |
| Argentina | America/Argentina/Buenos_Aires | +2 | No |
| Espana | Europe/Madrid | +6 | No |

> **Importante:** La diferencia se calcula respecto a Colombia (GMT-5). Por ejemplo:
> - Mexico (GMT-6) esta 1 hora atras de Colombia = -1
> - Argentina (GMT-3) esta 2 horas adelante de Colombia = +2
> - Espana (GMT+1) esta 6 horas adelante de Colombia = +6

#### Configuracion General

| Campo | Descripcion | Valor recomendado |
|-------|-------------|-------------------|
| **Horas minimas de anticipacion** | Tiempo minimo para reservar | 24 |
| **Dias maximos de anticipacion** | Maximo dias en futuro | 60 |
| **Nota de zona horaria** | Mensaje informativo | "La sesion sera en hora de Colombia (GMT-5)" |

---

## 2. Configuracion de Sesiones

Cada sesion tiene su propia configuracion de disponibilidad.

### Editar una sesion existente

1. En Sanity Studio, ir a **"Sesiones"**
2. Seleccionar la sesion a editar
3. Modificar los campos necesarios

### Campos principales para reservas

#### Informacion basica

| Campo | Descripcion | Ejemplo |
|-------|-------------|---------|
| **Titulo** | Nombre de la sesion | Sesion de Canalizacion |
| **Duracion** | Tiempo en minutos | 60 minutos |
| **Metodo de Entrega** | Como se realiza | Videollamada (Zoom) |
| **Precio (COP)** | Precio en pesos | 150000 |
| **Precio (USD)** | Precio en dolares | 40 |

#### Horario habitual (weeklySchedule)

Aqui se configuran los horarios de atencion por dia de la semana.

**Estructura:**
```
Lunes:
  - Inicio: 09:00, Fin: 12:00
  - Inicio: 15:00, Fin: 19:00

Martes:
  - Inicio: 09:00, Fin: 19:00

(etc.)
```

**Para configurar "Lunes a Viernes de 9am a 7pm":**

1. En cada dia (Lunes, Martes, Miercoles, Jueves, Viernes):
   - Click en "Add item" o "Agregar"
   - Inicio: `09:00`
   - Fin: `19:00`

2. Dejar Sabado y Domingo vacios (sin items)

**Para configurar horarios partidos (manana y tarde):**

1. Para Lunes:
   - Primer item: Inicio `09:00`, Fin `12:00`
   - Segundo item: Inicio `15:00`, Fin `19:00`

#### Restricciones de reserva

| Campo | Descripcion | Valor |
|-------|-------------|-------|
| **Tiempo Minimo de Reserva (horas)** | Anticipacion minima | 24 |
| **Maximo Tiempo de Reserva Anticipada (dias)** | Dias maximos | 60 |

#### Estado

| Campo | Descripcion |
|-------|-------------|
| **Activa** | Aceptando reservas normalmente |
| **Pausada** | Temporalmente no disponible |
| **Archivada** | Ya no se ofrece |

---

## 3. Como se muestra en la web

### Pagina /sesiones

Los datos se cargan automaticamente:

- **Duracion**: Se muestra "60 minutos" (desde `session.duration`)
- **Modalidad**: Se muestra "Videollamada" (desde `session.deliveryMethod`)
- **Dias**: Se muestra "Lunes a Viernes" (calculado desde `weeklySchedule`)
- **Precio**: Se muestra "$150.000 COP" y "~40 USD"

### Calendario

- Los dias festivos aparecen **deshabilitados** (gris, no clickeables)
- Los rangos bloqueados aparecen **deshabilitados**
- Los dias sin horarios configurados aparecen **deshabilitados**
- Solo los dias habiles con horarios aparecen **disponibles** (violeta)

### Selector de zona horaria

- Aparece debajo del calendario
- 4 botones: Colombia, Mexico, Argentina, Espana
- Al seleccionar otra zona, los horarios se convierten automaticamente
- Siempre muestra nota: "La sesion sera en hora de Colombia"

---

## 4. Ejemplos de configuracion

### Ejemplo 1: Configuracion basica

**Agenda de la sesión:**
```
Festivos:
- 2026-01-01, Ano Nuevo, recurrente
- 2026-12-25, Navidad, recurrente

Fechas bloqueadas:
(ninguna)

Zonas horarias:
- Colombia, America/Bogota, 0, por defecto

Horas minimas: 24
Dias maximos: 30
```

**Session (Canalizacion):**
```
Duracion: 60 minutos
Metodo: Videollamada
Precio COP: 150000
Precio USD: 40

Horarios:
- Lunes: 09:00 - 19:00
- Martes: 09:00 - 19:00
- Miercoles: 09:00 - 19:00
- Jueves: 09:00 - 19:00
- Viernes: 09:00 - 19:00

Estado: Activa
Destacada: Si
```

### Ejemplo 2: Configuracion avanzada

**Agenda de la sesión:**
```
Festivos:
- (todos los festivos colombianos)

Fechas bloqueadas:
- 2026-02-10 a 2026-02-15, Retiro espiritual
- 2026-07-01 a 2026-07-15, Vacaciones

Zonas horarias:
- Colombia, America/Bogota, 0, por defecto
- Mexico, America/Mexico_City, -1
- Argentina, America/Argentina/Buenos_Aires, +2
- Espana, Europe/Madrid, +6

Horas minimas: 48
Dias maximos: 60
Nota: "Todas las sesiones son en hora Colombia (GMT-5). Recibiras recordatorio 24h antes."
```

**Session (Canalizacion Premium):**
```
Duracion: 90 minutos
Metodo: Hibrido
Precio COP: 250000
Precio USD: 65

Horarios:
- Lunes: 10:00 - 12:00, 16:00 - 19:00
- Martes: 10:00 - 12:00, 16:00 - 19:00
- Miercoles: (cerrado)
- Jueves: 10:00 - 12:00, 16:00 - 19:00
- Viernes: 10:00 - 13:00
- Sabado: 10:00 - 13:00

Tiempo minimo: 48 horas
Maximo anticipacion: 45 dias
Estado: Activa
```

---

## 5. Preguntas frecuentes

### Como agrego un nuevo festivo?

1. Abrir la sesión de canalización en Studio → Feriados y vacaciones
2. En «Bloquear el día completo», añadir un feriado
3. Llenar fecha, nombre y si es recurrente
4. Guardar (Publish)

### Como bloqueo fechas para vacaciones?

1. Abrir la sesión de canalización en Studio → Feriados y vacaciones
2. En "Fechas Bloqueadas", click en "Add item"
3. Poner fecha inicio, fecha fin y motivo
4. Guardar (Publish)

### Como cambio los dias de atencion?

1. Ir a Sesiones y seleccionar la sesión de canalización
2. En «Horario habitual · se repite cada semana», modificar las franjas semanales
3. Para cerrar ese día todas las semanas, eliminar sus franjas. Para una sola fecha, usar «Bloquear una fecha».
4. Guardar (Publish)

### Como cambio el precio?

1. Ir a Sesiones y seleccionar la sesión de canalización
2. Modificar "Precio (COP)" y "Precio (USD)"
3. Guardar (Publish)

### Como pauso temporalmente las reservas?

1. Ir a Sesiones y seleccionar la sesión de canalización
2. Cambiar "Estado" a "Pausada"
3. Guardar (Publish)

### Los cambios se ven inmediatamente?

Publica el documento y recarga el calendario para ver la agenda actual. El servidor comprueba la agenda publicada al reservar.

---

## 6. Troubleshooting

### Los festivos no aparecen bloqueados

- Verificar que el documento de canalización este publicado
- Verificar que las fechas esten en formato correcto (YYYY-MM-DD)
- Limpiar cache del navegador

### No aparecen horarios disponibles

- Verificar que la sesion tenga "Horarios Disponibles" configurados
- Verificar que el dia seleccionado tenga al menos un rango de horas
- Verificar que el estado de la sesion sea "Activa"

### El selector de zona horaria no aparece

- Verificar que haya al menos una zona horaria configurada en la sesión
- Si no hay ninguna, se usan las 4 zonas por defecto automaticamente
