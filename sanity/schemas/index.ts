import blogPost from './blogPost'
import certificate from './certificate'
import course from './course'
import courseLesson from './courseLesson'
import courseModule from './courseModule'
import courseResource from './courseResource'
import discountCode from './discountCode'
import event from './event'
import freeContent from './freeContent'
import membershipPost from './membershipPost'
import membershipTier from './membershipTier'
import catalogPresentation from './objects/catalogPresentation'
import coursePrivateFile from './objects/coursePrivateFile'
import coverImage from './objects/coverImage'
import displaySettings from './objects/displaySettings'
import membershipAccess from './objects/membershipAccess'
import pricing from './objects/pricing'
import privateProductFile from './objects/privateProductFile'
import seo from './objects/seo'
import videoEmbed from './objects/videoEmbed'
import page from './page'
import premiumContent from './premiumContent'
import product from './product'
import quiz from './quiz'
import sessionConfig from './sessionConfig'
import testimonial from './testimonial'

export const schemaTypes = [
  // Objetos reutilizables (deben ir primero)
  catalogPresentation,
  privateProductFile,
  coursePrivateFile,
  seo,
  pricing,
  membershipAccess,
  coverImage,
  videoEmbed,
  displaySettings,

  // Sesiones (configuración unificada)
  sessionConfig,

  // Eventos
  event,

  // Contenido
  blogPost,
  freeContent,
  premiumContent,
  product,

  // Membresías
  membershipTier,
  membershipPost,

  // Academia
  course,
  courseModule,
  courseLesson,
  courseResource,
  quiz,
  certificate,
  discountCode,

  // Páginas Estáticas
  page,

  // Testimonios
  testimonial,
]
