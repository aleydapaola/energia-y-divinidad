const photoProjection = `
  alt, caption,
  "url": image.asset->url,
  "width": image.asset->metadata.dimensions.width,
  "height": image.asset->metadata.dimensions.height
`;

export function catalogPresentationProjection(field: "presentation" | "packPresentation" = "presentation", course = false) {
  return `
    "${field}": select(${field}.enabled == true => ${field} {
      enabled,
      blocks[]{
        _key, _type, title, body,
        photo {
          ${course ? `
            alt, caption,
            $visibility == "private" => {
              "privateUrl": select(defined(protectedImage.fileId) =>
                "/api/courses/" + $id + "/files/" + $id + "/" + protectedImage.fileId)
            },
            coalesce($visibility, "public") != "private" => {
              ${photoProjection}
            }
          ` : photoProjection}
        }
      }
    })
  `;
}
