# Guia de Sanity Studio - Energia y Divinidad

## Elegir el entorno antes de editar

Para preparar cambios, abre el [editor de PRUEBAS](https://energia-y-divinidad-git-preview-aleyda-paola-vargas-projects.vercel.app/studio).
Primero puede pedir acceso a Vercel; después inicia sesión en Sanity con tu cuenta autorizada.
Comprueba el título **«Energía y Divinidad — PRUEBAS — NO REAL»** antes de editar.
El botón «Publish» de este editor publica únicamente en la copia de pruebas.

Revisa el resultado en la [web de Preview](https://energia-y-divinidad-git-preview-aleyda-paola-vargas-projects.vercel.app/).
Las reservas del calendario «PRUEBAS — NO REAL — Energía y Divinidad» también son ficticias.
Los pagos están aparcados mientras se define la nueva configuración.

El [editor habitual](https://energiaydivinidad.sanity.studio/) corresponde a los contenidos reales.
No utilizarlo para pruebas. La copia nueva no modifica ese editor ni sus contenidos.

Después de aprobar un cambio, se trasladan únicamente los documentos y archivos necesarios a
producción, guardando los originales. Publicar código desde Git no copia los contenidos de Sanity.
No sustituir toda la base real por la copia de pruebas.

---

## Menu Principal

Cuando entres, veras un menu en el lado izquierdo con estas secciones:

| Icono | Seccion | Para que sirve |
|-------|---------|----------------|
| 🔮 | **Sesiones** | Configuracion completa de sesiones, horarios, festivos |
| 🎉 | Events | Eventos y retiros |
| 📝 | Blog Posts | Articulos del blog |
| 🎁 | Free Content | Contenido gratuito |
| ⭐ | Premium Content | Contenido premium |
| 👑 | Membership Tier | Niveles de membresia |
| 💜 | Membership Post | Publicaciones para miembros |
| 🛍️ | Products | Productos digitales |
| 📄 | Pages | Paginas estaticas |

---

## 1. Configurar tu Sesion de Canalizacion

La seccion **Sesiones** contiene TODA la configuracion de tu sesion: informacion, precios, horarios, festivos y vacaciones.

### Acceder a la configuracion:

1. Haz clic en **Sesiones** en el menu
2. Si no existe una configuracion, haz clic en **+ Create**
3. Si ya existe, haz clic en ella para editarla

### Pestanas disponibles:

| Pestana | Que contiene |
|---------|--------------|
| **Sesion** | Titulo, descripcion, imagen, precio, duracion |
| **Horarios** | Bloqueos puntuales y horario semanal |
| **Feriados y vacaciones** | Horas, días completos y periodos bloqueados |
| **Husos Horarios** | Zonas horarias para clientes internacionales |
| **Avanzado** | SEO, formularios, estado |

---

## 2. Horarios de canalización

### Cerrar unas horas de un solo día

En **Horarios → Bloquear horas de una fecha**, añade una franja. Elige la fecha en Colombia y marca **Desde** y **Hasta**. Por ejemplo, el lunes 14 de diciembre, de **15:00 a 17:00**. Pulsa **Publicar**. Las citas que se crucen con esa franja dejarán de ofrecerse. El resto del lunes y los demás lunes mantienen sus horarios. Las reservas confirmadas se conservan.

Puedes añadir varias franjas con la misma fecha. Para reabrir una, elimina esa entrada y publica. Si antes bloqueaste el día completo, quita también ese bloqueo antes de publicar.

### Cambiar el horario de todas las semanas

En la pestana **Horarios**, configura las franjas horarias para cada dia.

**IMPORTANTE**: Puedes agregar MULTIPLES franjas por dia (manana y tarde).

**Ejemplo de horario semanal**

| Dia | Franja 1 | Franja 2 |
|-----|----------|----------|
| **Lunes** | 08:00 - 12:00 | 14:00 - 17:00 |
| **Martes** | 10:00 - 12:00 | — |
| **Miercoles** | 08:00 - 12:00 | 15:00 - 17:00 |
| **Jueves** | 08:00 - 12:00 | 14:00 - 17:00 |
| **Viernes** | 08:00 - 12:00 | 14:00 - 17:00 |
| **Sabado** | 08:00 - 12:00 | — |
| **Domingo** | — (no disponible) | — |

**Como configurarlo:**

1. Ve a la pestana **Horarios**
2. En **Lunes**, haz clic en **Add item**
3. Escribe la hora de inicio: `08:00`
4. Escribe la hora de fin: `12:00`
5. Haz clic en **Add item** de nuevo para la franja de la tarde
6. Escribe inicio: `14:00` y fin: `17:00`
7. Repite para cada dia de la semana

El sistema automaticamente:
- Generara franjas de 90 minutos (segun la duracion de la sesion)
- NO mostrara horarios fuera de tus franjas (almuerzo, etc.)
- Bloqueara reservas en horarios no disponibles

---

## 3. Agregar Dias Festivos

En **Feriados y vacaciones**, abre **Bloquear el día completo**.

1. Haz clic en **Add item** para cada festivo
2. Completa:

| Campo | Ejemplo |
|-------|---------|
| **Fecha** | 2026-01-01 |
| **Nombre del Festivo** | Ano Nuevo |
| **Se repite cada ano** | Activar si es festivo anual (Navidad, etc.) |

**Festivos Colombia 2026 sugeridos:**
- 1 Enero - Ano Nuevo (recurrente)
- 6 Enero - Reyes Magos
- 23 Marzo - San Jose
- 9 Abril - Jueves Santo
- 10 Abril - Viernes Santo
- 1 Mayo - Dia del Trabajo (recurrente)
- 25 Mayo - Ascension
- 15 Junio - Corpus Christi
- 22 Junio - Sagrado Corazon
- 29 Junio - San Pedro y San Pablo
- 20 Julio - Independencia (recurrente)
- 7 Agosto - Batalla de Boyaca (recurrente)
- 17 Agosto - Asuncion
- 12 Octubre - Dia de la Raza
- 2 Noviembre - Todos los Santos
- 16 Noviembre - Independencia de Cartagena
- 8 Diciembre - Inmaculada Concepcion (recurrente)
- 25 Diciembre - Navidad (recurrente)

---

## 4. Bloquear Fechas (vacaciones, retiros)

En **Feriados y vacaciones**, abre **Fechas Bloqueadas**.

1. Haz clic en **Add item**
2. Completa:

| Campo | Ejemplo |
|-------|---------|
| **Fecha Inicio** | 2026-03-15 |
| **Fecha Fin** | 2026-03-22 |
| **Motivo** | Retiro de meditacion en Villa de Leyva |

Esto bloqueara todas las fechas en ese rango para que nadie pueda reservar.

---

## 5. Configurar Husos Horarios

En la pestana **Husos Horarios**, agrega las zonas que quieres mostrar:

**Zonas recomendadas:**

| Etiqueta | Identificador IANA | Diferencia con Colombia |
|----------|-------------------|--------------------------|
| Colombia (GMT-5) | America/Bogota | 0 |
| Mexico (GMT-6) | America/Mexico_City | -1 |
| Argentina (GMT-3) | America/Argentina/Buenos_Aires | +2 |
| Espana (GMT+1) | Europe/Madrid | +6 |

Para la zona por defecto (Colombia), activa **Es la zona por defecto**.

---

## 6. Publicar Contenido para Miembros

### Crear una publicacion de membresia:

1. Haz clic en **Membership Post** en el menu
2. Haz clic en **+ Create new Membership Post**
3. Completa:

| Campo | Que poner |
|-------|-----------|
| **Title** | Titulo de la publicacion |
| **Content** | El contenido (texto, imagenes, videos) |
| **Tier** | Nivel de membresia requerido para verlo |
| **Published** | Activar cuando este listo |

4. Haz clic en **Publish**

---

## 7. Crear Eventos

1. Haz clic en **Events** en el menu
2. Haz clic en **+ Create new Event**
3. Completa los campos (titulo, fecha, lugar, precio, etc.)
4. Haz clic en **Publish**

---

## 8. Escribir en el Blog

1. Haz clic en **Blog Posts** en el menu
2. Haz clic en **+ Create new Blog Post**
3. Escribe tu articulo
4. Haz clic en **Publish**

---

## Consejos Importantes

### Guardar vs Publicar

- **Guardar (Save)**: Guarda cambios pero NO los hace visibles en la web
- **Publicar (Publish)**: Hace los cambios visibles para todos

### Si algo sale mal

- Puedes deshacer cambios con el boton de historial (icono de reloj)
- Cada version se guarda automaticamente

### Imagenes

- Formatos recomendados: JPG, PNG, WebP
- Tamano maximo: 12 MB
- Las imagenes se optimizan automaticamente

---

## Soporte

Si tienes dudas o problemas, contacta a Xavier.

---

*Ultima actualizacion: Enero 2026*
