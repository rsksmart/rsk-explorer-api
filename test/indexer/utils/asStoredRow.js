// Prisma reads an unset column back as null, never undefined.
export const asStoredRow = entity => Object.fromEntries(
  Object.entries(entity).map(([key, value]) => [key, value === undefined ? null : value])
)
