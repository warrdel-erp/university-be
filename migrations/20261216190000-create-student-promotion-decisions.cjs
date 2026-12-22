'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      const rawTables = await queryInterface.showAllTables({ transaction });
      const tables = rawTables.map((tbl) =>
        typeof tbl === 'string' ? tbl : tbl.tableName || tbl.name || String(tbl)
      );

      if (!tables.includes('student_promotion_decisions')) {
        await queryInterface.createTable(
          'student_promotion_decisions',
          {
            student_promotion_decision_id: {
              type: Sequelize.INTEGER,
              primaryKey: true,
              autoIncrement: true,
              allowNull: false,
            },
            university_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'university', key: 'university_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            institute_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'institute', key: 'institute_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            campus_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'campus', key: 'campus_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            batch_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'batch', key: 'batch_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            student_id: {
              type: Sequelize.INTEGER,
              allowNull: false,
              references: { model: 'students', key: 'student_id' },
              onUpdate: 'CASCADE',
              onDelete: 'CASCADE',
            },
            current_term: {
              type: Sequelize.INTEGER,
              allowNull: false,
            },
            target_term: {
              type: Sequelize.INTEGER,
              allowNull: true,
            },
            target_class_section_term_id: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'class_section_term', key: 'class_section_term_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            decision_status: {
              type: Sequelize.ENUM('PROPOSED', 'CONFIRMED', 'CANCELLED'),
              allowNull: false,
              defaultValue: 'PROPOSED',
            },
            decision_action: {
              type: Sequelize.ENUM(
                'PROMOTE',
                'RETAIN',
                'DEFER',
                'CONDITIONAL_PROMOTION',
                'COMPLETE_PROGRAMME',
                'KEEP_PENDING',
                'SCHEDULED'
              ),
              allowNull: false,
            },
            is_overridden: {
              type: Sequelize.BOOLEAN,
              allowNull: false,
              defaultValue: true,
            },
            decision_reason: {
              type: Sequelize.STRING(500),
              allowNull: true,
            },
            reassessment_event: {
              type: Sequelize.STRING(255),
              allowNull: true,
            },
            remarks: {
              type: Sequelize.TEXT,
              allowNull: true,
            },
            effective_date: {
              type: Sequelize.DATEONLY,
              allowNull: true,
            },
            confirmed_at: {
              type: Sequelize.DATE,
              allowNull: true,
            },
            confirmed_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            created_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            updated_by: {
              type: Sequelize.INTEGER,
              allowNull: true,
              references: { model: 'users', key: 'user_id' },
              onUpdate: 'CASCADE',
              onDelete: 'SET NULL',
            },
            created_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
            updated_at: {
              type: Sequelize.DATE,
              allowNull: false,
              defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
            },
          },
          { transaction }
        );

        await queryInterface.addConstraint('student_promotion_decisions', {
          fields: ['batch_id', 'student_id', 'current_term'],
          type: 'unique',
          name: 'uq_student_promotion_decision_batch_student_term',
          transaction,
        });
      }
    });
  },

  async down(queryInterface) {
    return queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('student_promotion_decisions', { transaction });
    });
  },
};
