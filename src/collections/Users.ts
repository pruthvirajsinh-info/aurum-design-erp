import type { CollectionConfig } from 'payload';

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
    hidden: ({ user }) => {
      if (!user?.role) return true;
      const roleArray = Array.isArray(user.role) ? user.role : [user.role];
      const isSuperAdmin = roleArray.some((r: any) => 
         (typeof r === 'object' ? r.slug : r) === 'super-admin'
      );
      return !isSuperAdmin;
    },
  },
  auth: true,
  fields: [
    {
      name: 'role',
      type: 'relationship',
      relationTo: 'roles',
      hasMany: true,
      required: true,
      admin: {
        position: 'sidebar',
      },
    },
  ],
};
