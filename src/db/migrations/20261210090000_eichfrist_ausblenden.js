// Eichfrist-Hinweis je Zaehler wegklickbar: gespeichert wird die Frist, fuer die
// ausgeblendet wurde. Aendert sich die Eichfrist, erscheint der Hinweis wieder.
exports.up = async function up(knex) {
  await knex.schema.alterTable('meters', (t) => {
    t.string('eichfrist_ausgeblendet', 10);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('meters', (t) => {
    t.dropColumn('eichfrist_ausgeblendet');
  });
};
