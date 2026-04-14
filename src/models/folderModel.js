// Folder model for folder.json
// Defines the schema for a folder/location/building entity

export const FolderModel = {
  id: 'string', // Unique identifier
  title: 'string',
  icon: 'string',
  viewType: 'string',
  data: 'string',
  parentId: 'string|null',
};
