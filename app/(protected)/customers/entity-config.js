export const ENTITY_CONFIG = {
  customer: {
    type: 'customer',
    singular: 'Customer',
    singularLower: 'customer',
    plural: 'Customers',
    pluralLower: 'customers',
    basePath: '/customers',
    addPath: '/customers/add',
    editPath: (id) => `/customers/${id}/edit`,
    filePrefix: 'customers-report',
    reportTitle: 'Customers Report',
    sheetName: 'Customers',
    notificationModule: 'customer',
    notificationEntityType: 'customer',
  },
  vendor: {
    type: 'vendor',
    singular: 'Vendor',
    singularLower: 'vendor',
    plural: 'Vendors',
    pluralLower: 'vendors',
    basePath: '/vendors',
    addPath: '/vendors/add',
    editPath: (id) => `/vendors/${id}/edit`,
    filePrefix: 'vendors-report',
    reportTitle: 'Vendors Report',
    sheetName: 'Vendors',
    notificationModule: 'vendor',
    notificationEntityType: 'vendor',
  },
};

export function getEntityConfig(entityType = 'customer') {
  return entityType === 'vendor' ? ENTITY_CONFIG.vendor : ENTITY_CONFIG.customer;
}
