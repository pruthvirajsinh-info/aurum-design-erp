import { Payload } from 'payload';
import { baseCollectionList, actions } from './const';

const { SUPER } = process.env;
const [email, password] = SUPER?.split(',') || [];

export const setOnInit = async (payload: Payload) => {

  if (!email || !password) {
    console.log('SUPER environment variable is not set');
    return;
  }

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

  let superAdminRoleResult = await payload.find({
    collection: 'roles',
    where: {
      slug: {
        equals: 'super-admin',
      },
    },
    limit: 1,
  });

  if (superAdminRoleResult.docs.length === 0) {
    // Check if role exists by title (Migration support)
    const existingByTitle = await payload.find({
      collection: 'roles',
      where: {
        title: {
          equals: 'Super Admin',
        },
      },
      limit: 1,
    });

    if (existingByTitle.docs.length > 0) {
      console.log('Migrating existing Super Admin role to include slug...');
      const updatedRole = await payload.update({
        collection: 'roles',
        id: existingByTitle.docs[0].id,
        data: {
          slug: 'super-admin',
        },
      });
      superAdminID = updatedRole.id;
    } else {
      const superAdminCreated = await payload.create({
        collection: 'roles',
        data: {
          title: 'Super Admin',
          slug: 'super-admin',
          permissions: permissionIds,
        },
      });
      console.log('Super Admin role created');
      superAdminID = superAdminCreated.id;
    }
  } else {
    superAdminID = superAdminRoleResult.docs[0].id;
  }

  const superAdminUser = await payload.find({
    collection: 'users',
    limit: 1,
    where: {
      email: {
        equals: email,
      },
    },
  });

  if (!superAdminUser.docs.length) {
    await payload.create({
      collection: 'users',
      data: {
        email: email,
        password: password,
        role: [superAdminID],
      },
    });

    console.log('Super Admin user created');
  }
};
