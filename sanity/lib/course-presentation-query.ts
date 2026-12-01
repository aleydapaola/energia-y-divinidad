import { catalogPresentationProjection } from "./catalog-presentation";
import { coverImageProjection, membershipAccessProjection, pricingProjection } from "./projections";

const lessonFields = `
  _id, title, "slug": slug.current, lessonType, videoDuration, isFreePreview, order
`;

// Used by the storefront only. The player has a separate query and authorization.
export const COURSE_PRESENTATION_QUERY = `
  *[_type == "course" && _id == $id && published == true &&
    coalesce(visibility, "public") == $visibility][0]{
    _id, title, slug, shortDescription, description,
    visibility, courseType, totalDuration, difficulty, instructor,
    whatYouWillLearn, requirements,
    "previewVideoUrl": select($visibility != "private" => previewVideoUrl),
    ${coverImageProjection}, ${membershipAccessProjection}, ${pricingProjection},
    ${catalogPresentationProjection("presentation", true)},
    "simpleLesson": select(simpleLesson->published != false => simpleLesson->{ ${lessonFields} }),
    "modules": modules[]{
      ...select(
        _type == "reference" => @->{
          _id, title, description, order,
          "lessons": (lessons[]->)[defined(_id) && published != false]{ ${lessonFields} }
        },
        _type == "courseModuleAssignment" => {
          "_id": coalesce(module->_id, _key),
          "title": coalesce(customTitle, module->title),
          "description": coalesce(customDescription, module->description),
          "order": coalesce(order, module->order),
          "lessons": select(
            count(lessons) > 0 => lessons[defined(lesson->_id) && coalesce(published, lesson->published, true)]{
              "_id": lesson->_id,
              "title": lesson->title,
              "slug": lesson->slug.current,
              "lessonType": lesson->lessonType,
              "videoDuration": lesson->videoDuration,
              "isFreePreview": coalesce(isFreePreview, lesson->isFreePreview),
              "order": lesson->order
            },
            (module->lessons[]->)[defined(_id) && published != false]{ ${lessonFields} }
          )
        }
      )
    } | order(order asc)
  }
`;
