import { CollectionConfig } from 'payload';
import { Users } from '@/collections/Users';
import { Media } from '@/collections/Media';
import { Permissions } from '@/collections/Permissions';
import { Roles } from '@/collections/Roles';

export const baseCollectionList: CollectionConfig[] = [
  Users,
  Media,
  Permissions,
  Roles,
];

export const collectionSlugs = baseCollectionList.map((c) => c.slug);

export const actions = [
  'admin',
  'create',
  'delete',
  'read',
  'readVersions',
  'unlock',
  'update',
] as const;
