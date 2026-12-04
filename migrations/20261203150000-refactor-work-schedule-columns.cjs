'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('schedule');

    const columnsToAdd = [
      ['schedule_type', { type: Sequelize.STRING(100), allowNull: false, defaultValue: 'Fixed Schedule', after: 'schedule_name' }],
      ['description', { type: Sequelize.TEXT, allowNull: true, after: 'schedule_type' }],
      ['effective_from', { type: Sequelize.DATEONLY, allowNull: true, after: 'description' }],
      ['effective_to', { type: Sequelize.DATEONLY, allowNull: true, after: 'effective_from' }],
      ['working_days', { type: Sequelize.JSON, allowNull: true, after: 'effective_to' }],
      ['weekly_off_pattern', { type: Sequelize.STRING(50), allowNull: false, defaultValue: 'SAME_EVERY_WEEK', after: 'working_days' }],
      ['specific_off_pattern', { type: Sequelize.STRING(150), allowNull: true, after: 'weekly_off_pattern' }],
      ['working_hours_mode', { type: Sequelize.STRING(50), allowNull: false, defaultValue: 'SAME_ALL_DAYS', after: 'specific_off_pattern' }],
      ['overnight_shift', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false, after: 'working_hours_mode' }],
      ['breaks', { type: Sequelize.JSON, allowNull: true, after: 'end_time' }],
      ['day_groups', { type: Sequelize.JSON, allowNull: true, after: 'breaks' }],
      ['applicability', { type: Sequelize.JSON, allowNull: true, after: 'day_groups' }],
      ['shift_duration_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'applicability' }],
      ['total_break_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'shift_duration_minutes' }],
      ['paid_break_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'total_break_minutes' }],
      ['unpaid_break_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'paid_break_minutes' }],
      ['net_working_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'unpaid_break_minutes' }],
      ['payable_minutes', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0, after: 'net_working_minutes' }],
      ['status', { type: Sequelize.ENUM('Draft', 'Published'), allowNull: false, defaultValue: 'Draft', after: 'payable_minutes' }],
      ['published_at', { type: Sequelize.DATE, allowNull: true, after: 'status' }],
    ];

    for (const [colName, colDef] of columnsToAdd) {
      if (!table[colName]) {
        await queryInterface.addColumn('schedule', colName, colDef);
      }
    }

    if (table.start_time) {
      await queryInterface.changeColumn('schedule', 'start_time', {
        type: Sequelize.TIME,
        allowNull: true,
      });
    }

    if (table.end_time) {
      await queryInterface.changeColumn('schedule', 'end_time', {
        type: Sequelize.TIME,
        allowNull: true,
      });
    }

    // Remove unused legacy columns
    const unusedColumns = [
      'shift_hours',
      'min_start_time',
      'min_end_time',
      'max_start_time',
      'max_end_time',
      'break_time',
      'accept_extra_hours',
    ];

    for (const colName of unusedColumns) {
      if (table[colName]) {
        await queryInterface.removeColumn('schedule', colName);
      }
    }

    // Backfill default working_days where null
    await queryInterface.sequelize.query(`
      UPDATE schedule
      SET working_days = JSON_ARRAY('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat')
      WHERE working_days IS NULL
    `);

    // Ensure schedule_assign matches ScheduleAssignModel (user_id instead of legacy employee_id)
    const saTable = await queryInterface.describeTable('schedule_assign');
    if (!saTable.user_id) {
      await queryInterface.addColumn('schedule_assign', 'user_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        after: 'schedule_id',
      });

      if (saTable.employee_id) {
        await queryInterface.sequelize.query(`
          UPDATE schedule_assign sa
          JOIN employee e ON sa.employee_id = e.employee_id
          SET sa.user_id = e.user_id
          WHERE sa.user_id IS NULL
        `);
      }
    }

    if (saTable.employee_id && saTable.employee_id.allowNull === false) {
      await queryInterface.changeColumn('schedule_assign', 'employee_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
      });
    }
  },

  async down(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('schedule');

    const legacyColumns = [
      ['shift_hours', { type: Sequelize.INTEGER, allowNull: false, defaultValue: 8 }],
      ['min_start_time', { type: Sequelize.TIME, allowNull: false, defaultValue: '09:00:00' }],
      ['min_end_time', { type: Sequelize.TIME, allowNull: false, defaultValue: '18:00:00' }],
      ['max_start_time', { type: Sequelize.TIME, allowNull: false, defaultValue: '09:00:00' }],
      ['max_end_time', { type: Sequelize.TIME, allowNull: false, defaultValue: '18:00:00' }],
      ['break_time', { type: Sequelize.TIME, allowNull: true }],
      ['accept_extra_hours', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false }],
    ];

    for (const [colName, colDef] of legacyColumns) {
      if (!table[colName]) {
        await queryInterface.addColumn('schedule', colName, colDef);
      }
    }

    const addedColumns = [
      'published_at',
      'status',
      'payable_minutes',
      'net_working_minutes',
      'unpaid_break_minutes',
      'paid_break_minutes',
      'total_break_minutes',
      'shift_duration_minutes',
      'applicability',
      'day_groups',
      'breaks',
      'overnight_shift',
      'working_hours_mode',
      'specific_off_pattern',
      'weekly_off_pattern',
      'working_days',
      'effective_to',
      'effective_from',
      'description',
      'schedule_type',
    ];

    for (const colName of addedColumns) {
      if (table[colName]) {
        await queryInterface.removeColumn('schedule', colName);
      }
    }
  },
};
