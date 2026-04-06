import type { CollectionConfig } from 'payload';

export const Roles: CollectionConfig = {
  slug: 'roles',
  admin: {
    useAsTitle: 'title',
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'permissions',
      type: 'relationship',
      relationTo: 'permissions',
      hasMany: true,
      admin: {
        components: {
          Field: '@/components/PermissionsTable#PermissionsTable',
        },
      },
    },
  ],
};
