// 2FA (TOTP): Geheimnis verschluesselt, Zeitfenster-Zaehler gegen Wiederverwendung, Wiederherstellungscodes nur als Hash.
exports.up = async function up(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.text('totp_secret_enc');
    t.boolean('totp_enabled').notNullable().defaultTo(false);
    t.bigInteger('totp_last_counter').notNullable().defaultTo(0);
    t.text('totp_recovery');
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => {
    t.dropColumn('totp_secret_enc');
    t.dropColumn('totp_enabled');
    t.dropColumn('totp_last_counter');
    t.dropColumn('totp_recovery');
  });
};
