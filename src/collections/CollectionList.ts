import { CollectionConfig, PayloadRequest } from 'payload';
import { actions, baseCollectionList } from '@/utils/const';
import { setAccessControl } from '@/utils/setAccessControl';

export function modifyCollection(collection: CollectionConfig): CollectionConfig {
  const modifiedFields: any[] = [
    ...(collection.fields || []),
    {
      name: 'createdBy',
      type: 'relationship',
      relationTo: 'users',
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
    },
    {
      name: 'updatedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: {
        readOnly: true,
        position: 'sidebar',
      },
    },
  ];

  const beforeChangeHook = ({
    req,
    operation,
    data,
  }: {
    req: any;
    operation: string;
    data: any;
  }) => {
    if (operation === 'create') {
      data.createdBy = req.user?.id;
    }
    data.updatedBy = req.user?.id;
    return data;
  };

  const existingBeforeChange = collection.hooks?.beforeChange || [];

  const modifiedHooks = {
    ...collection.hooks,
    beforeChange: [beforeChangeHook, ...existingBeforeChange],
  };

  const modifiedAccess: any = actions.reduce(
    (acc, action) => ({
      ...acc,
      [action]: ({ req }: { req: PayloadRequest }) =>
        setAccessControl(req.user, `${collection.slug}:${action}`),
    }),
    {},
  );

  return {
    ...collection,
    fields: modifiedFields,
    hooks: modifiedHooks,
    access: modifiedAccess,
  };
}

const CollectionList = baseCollectionList.map(modifyCollection);

export default CollectionList;
