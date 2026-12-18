// Selbstregistrierung: beantragte Konten sind inaktiv und "pending", bis der Administrator sie freigibt.
exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => { t.boolean('pending').notNullable().defaultTo(false); });
};
exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => { t.dropColumn('pending'); });
};
