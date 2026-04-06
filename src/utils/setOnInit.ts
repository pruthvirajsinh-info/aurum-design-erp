import { Payload } from 'payload';
import { baseCollectionList, actions } from './const';

const { SUPER_ADMIN_USERNAME, SUPER_ADMIN_PASSWORD } = process.env;

export const setOnInit = async (payload: Payload) => {
  const filteredCollections = baseCollectionList
    .map((c) => c.slug)
    .filter((slug): slug is string => Boolean(slug) && !slug.startsWith('payload-'));

  console.log('onInit payload collections', filteredCollections);

  const toTitleCase = (slug: string) =>
    slug
      .split(/[-_ ]+/)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');

  let permissionIds: any[] = [];

  for (const slug of filteredCollections) {
    for (const action of actions) {
      const value = `${slug}:${action}`;
      const title = `${toTitleCase(slug)} ${toTitleCase(action)}`;

      const existing = await payload.find({
        collection: 'permissions',
        where: {
          value: {
            equals: value,
          },
        },
        limit: 1,
      });

      if (!existing.docs.length) {
        const newPermission = await payload.create({
          collection: 'permissions',
          data: {
            title,
            value,
          },
        });
        console.log('newPermission created:', newPermission.title);
        permissionIds.push(newPermission.id);
      } else {
        permissionIds.push(existing.docs[0].id);
      }
    }
  }

  let superAdminID: any;

  const superAdminRole = await payload.find({
    collection: 'roles',
    where: {
      title: {
        equals: 'Super Admin',
      },
    },
    limit: 1,
  });

  if (!superAdminRole.docs.length) {
    const superAdminCreated = await payload.create({
      collection: 'roles',
      data: {
        title: 'Super Admin',
        permissions: permissionIds,
      },
    });

    console.log('Super Admin role created');
    superAdminID = superAdminCreated.id;
  } else {
    superAdminID = superAdminRole.docs[0].id;
  }

  const superAdminUser = await payload.find({
    collection: 'users',
    limit: 1,
    where: {
      email: {
        equals: SUPER_ADMIN_USERNAME || 'admin@admin.com',
      },
    },
  });

  if (!superAdminUser.docs.length) {
    await payload.create({
      collection: 'users',
      data: {
        email: SUPER_ADMIN_USERNAME || 'admin@admin.com',
        password: SUPER_ADMIN_PASSWORD || 'admin123',
        role: [superAdminID],
      },
    });

    console.log('Super Admin user created');
  }
};
