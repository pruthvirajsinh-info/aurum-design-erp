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
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      admin: {
        description: 'Unique identifier for the role (small letters and "-" only)',
      },
      validate: (val: any) => {
        if (!val || typeof val !== 'string') return 'Slug is required';
        const regex = /^[a-z-]+$/;
        return regex.test(val) || 'Slug must only contain small letters and hyphens ("-")';
      },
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
