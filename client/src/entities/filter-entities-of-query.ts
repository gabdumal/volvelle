interface EntityOfSearchDetails {
  description: string;
  name: string;
}

const filterEntitiesOfQuery = <TEntity extends EntityOfSearchDetails>(
  entities: readonly TEntity[],
  searchQuery: string,
): TEntity[] => {
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();

  return entities.filter((entity) =>
    `${entity.name} ${entity.description}`.toLocaleLowerCase().includes(normalizedSearch),
  );
};

export { filterEntitiesOfQuery };
export type { EntityOfSearchDetails };
