const roles = [
	{
		slug: 'superadmin',
		isProtected: true,
		name: 'Super Administrator',
		description: 'Super Administrator with complete access and control over the entire system.',
	},
	{
		slug: 'admin',
		isProtected: true,
		name: 'Administrator',
		description: 'Administrator with access to manage users, settings, and system operations.',
	},
	{
		slug: 'staff',
		name: 'Staff',
		description: 'Staff member with limited access based on assigned permissions.',
	},
];

module.exports = roles;