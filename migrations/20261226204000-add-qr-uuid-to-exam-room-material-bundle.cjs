"use strict";

const { v4: uuidv4 } = require("uuid");

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable(
        "exam_room_material_bundle",
        { transaction },
      );

      // 1. Add qr_uuid column if missing (nullable initially for safe backfill)
      if (!table.qr_uuid) {
        await queryInterface.addColumn(
          "exam_room_material_bundle",
          "qr_uuid",
          {
            type: Sequelize.CHAR(36),
            allowNull: true,
            after: "bundle_code",
          },
          { transaction },
        );
      }

      // 2. Backfill existing bundle rows with unique UUIDv4 values
      const [rowsWithoutQrUuid] = await queryInterface.sequelize.query(
        `SELECT exam_room_material_bundle_id FROM exam_room_material_bundle WHERE qr_uuid IS NULL OR qr_uuid = '';`,
        { transaction },
      );

      if (rowsWithoutQrUuid && rowsWithoutQrUuid.length > 0) {
        for (const row of rowsWithoutQrUuid) {
          await queryInterface.sequelize.query(
            `UPDATE exam_room_material_bundle SET qr_uuid = :qrUuid WHERE exam_room_material_bundle_id = :bundleId;`,
            {
              replacements: {
                qrUuid: uuidv4(),
                bundleId: row.exam_room_material_bundle_id,
              },
              transaction,
            },
          );
        }
      }

      // 3. Enforce NOT NULL once backfilled
      await queryInterface.changeColumn(
        "exam_room_material_bundle",
        "qr_uuid",
        {
          type: Sequelize.CHAR(36),
          allowNull: false,
        },
        { transaction },
      );

      // 4. Add unique index on qr_uuid
      const indexes = await queryInterface.showIndex(
        "exam_room_material_bundle",
        { transaction },
      );
      const hasUniqueIndex = indexes.some(
        (idx) => idx.name === "uq_exam_room_material_bundle_qr_uuid",
      );
      if (!hasUniqueIndex) {
        await queryInterface.addIndex("exam_room_material_bundle", ["qr_uuid"], {
          unique: true,
          name: "uq_exam_room_material_bundle_qr_uuid",
          transaction,
        });
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const table = await queryInterface.describeTable(
        "exam_room_material_bundle",
        { transaction },
      );

      if (table.qr_uuid) {
        const indexes = await queryInterface.showIndex(
          "exam_room_material_bundle",
          { transaction },
        );
        const hasUniqueIndex = indexes.some(
          (idx) => idx.name === "uq_exam_room_material_bundle_qr_uuid",
        );
        if (hasUniqueIndex) {
          await queryInterface.removeIndex(
            "exam_room_material_bundle",
            "uq_exam_room_material_bundle_qr_uuid",
            { transaction },
          );
        }
        await queryInterface.removeColumn(
          "exam_room_material_bundle",
          "qr_uuid",
          { transaction },
        );
      }

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
