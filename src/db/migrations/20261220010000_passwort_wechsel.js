// Pflicht zum Passwortwechsel (Erstzugang admin/admin, vom Administrator gesetzte Passwoerter).
exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => { t.boolean('must_change_password').notNullable().defaultTo(false); });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => { t.dropColumn('must_change_password'); });
};
