import sequelize from "../database/sequelizeConfig.js";
import { DataTypes } from 'sequelize';
import university from './universityModel.js';
import campus from './campusModel.js';
import institute from './instituteModel.js';
import affiliatedUniversity from './affiliatedUniversityModel.js';
import course from './courseModel.js';
import specialization from "./specializationModel.js";
import { documentStatus, studentAdmissionStatus, studentStatus } from '../constant.js';
import employeeCodeMasterType from "./employeeCodeMasterTypeModel.js";
import users from "./userModel.js";
import sessionModel from "./sessionModel.js";
import classSectionTermModel from "./classSectionTermModel.js";

const studentModel = sequelize.define(
    'students',
    {
        studentId: {
            type: DataTypes.INTEGER,
            primaryKey: true,
            autoIncrement: true,
            field: 'student_id'
        },
        uuid: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            allowNull: false,
            unique: true,
            field: 'uuid'
        },
        userId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'user_id',
            references: {
                model: users,
                key: 'user_id'
            }
        },
        universityId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'university_id',
            references: {
                model: university,
                key: 'university_id'
            }
        },
        campusId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'campus_id',
            references: {
                model: campus,
                key: 'campus_id'
            }
        },
        instituteId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'institute_id',
            references: {
                model: institute,
                key: 'institute_id'
            }
        },
        affiliatedUniversityId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'affiliated_university_id',
            references: {
                model: affiliatedUniversity,
                key: 'affiliated_university_id'
            }
        },
        courseLevelId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'course_level_id',
            references: {
                model: employeeCodeMasterType,
                key: 'employee_code_master_type_id'
            }
        },
        courseId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'course_id',
            references: {
                model: course,
                key: 'course_id'
            }
        },
        departmentId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'department_id',
            references: {
                model: 'department',
                key: 'department_id'
            }
        },
        specializationId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'specialization_id',
            references: {
                model: specialization,
                key: 'specialization_id'
            }
        },
        sessionId: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'session_id',
            references: {
                model: sessionModel,
                key: 'session_id'
            }
        },
        batchId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'batch_id',
            references: {
                model: 'batch',
                key: 'batch_id',
            },
        },
        /**
         * FK to batch — the active studying batch entity.
         * Starts equal to batchId on admission and updates on cross-batch retention.
         */
        studyBatchId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'study_batch_id',
            references: {
                model: 'batch',
                key: 'batch_id',
            },
        },
        classSectionTermId: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'class_section_term_id',
            references: {
                model: classSectionTermModel,
                key: 'class_section_term_id'
            }
        },
        scholarNumber: {
            type: DataTypes.STRING(150),
            allowNull: false,
            field: 'scholar_number'
        },
        enrollNumber: {
            type: DataTypes.STRING(50),
            allowNull: true,
            field: 'enroll_number',
            // unique:true
        },
        admissionNumber: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'admission_number',
        },
        rollNumber: {
            type: DataTypes.STRING(100),
            allowNull: true,
            unique: true,
            field: 'roll_number',
        },
        firstName: {
            type: DataTypes.STRING(100),
            allowNull: false,
            field: 'first_name'
        },
        middleName: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'middle_name',
        },
        lastName: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'last_name'
        },
        fatherName: {
            type: DataTypes.STRING(150),
            allowNull: false,
            field: 'father_name'
        },
        annualIncome: {
            type: DataTypes.FLOAT,
            allowNull: true,
            field: 'annual_income'
        },
        motherName: {
            type: DataTypes.STRING(150),
            allowNull: true,
            field: 'mother_name'
        },
        birthDate: {
            type: DataTypes.DATE,
            allowNull: false,
            field: 'birth_date'
        },
        admisssionDate: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'admission_date'
        },
        enrollDate: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'enroll_date'
        },
        studentAdmissionStatus: {
            type: DataTypes.ENUM(...studentAdmissionStatus),
            allowNull: true,
            field: 'student_admission_status'
        },
        currentClass: {
            type: DataTypes.STRING,
            allowNull: true,
            field: 'current_class'
        },
        studentPhoto: {
            type: DataTypes.JSON,
            allowNull: true,
            field: 'student_photo'
        },
        signature: {
            type: DataTypes.JSON,
            allowNull: true,
        },
        phoneNumber: {
            type: DataTypes.STRING(50),
            allowNull: false,
            field: 'phone_number'
        },
        mobileNumber: {
            type: DataTypes.STRING(50),
            allowNull: true,
            field: 'mobile_number'
        },
        email: {
            type: DataTypes.STRING(100),
            allowNull: false,
        },
        parentEmail: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'parent_email'
        },
        parentNumber: {
            type: DataTypes.STRING(50),
            allowNull: true,
            field: 'parent_number'
        },
        aadharNumber: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'aadhar_number'
        },
        panNumber: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'pan_number'
        },
        abcId: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'abc_id'
        },
        AdditionalNotes: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'additional_notes'
        },
        bankName: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'bank_name'
        },
        accountNumber: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'account_number'
        },
        ifscCode: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'ifsc_code'
        },
        placeOfBirth: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'place_of_birth'
        },
        studentStatus: {
            type: DataTypes.ENUM(...studentStatus),
            allowNull: true,
            field: 'student_status'
        },
        cancelDate: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'cancel_date'
        },
        cancelReason: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'cancel_reason'
        },
        generalRemark: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'general_remark'
        },
        preference: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        documentStatus: {
            type: DataTypes.ENUM(...documentStatus),
            allowNull: true,
            defaultValue: 'Pending Documents',
            field: 'document_status',
        },
        feeStatus: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            field: 'fee_status',
        },
        pAddress: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'p_address'
        },
        pPincode: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'p_pincode'
        },
        pCountry: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'p_country',
        },
        pState: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'p_state',
        },
        pCity: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'p_city',
        },
        contact: {
            type: DataTypes.STRING(100),
            allowNull: true
        },
        cAddress: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'c_address'
        },
        cPincode: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'c_pincode'
        },
        cCountry: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'c_country',
        },
        cState: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'c_state',
        },
        cCity: {
            type: DataTypes.STRING(100),
            allowNull: true,
            field: 'c_city',
        },
        /**
         * Legacy batch year integer (e.g. 2024).
         * @deprecated — use batchId (FK to batch) instead.
         * Kept nullable during transition.
         */
        batchYear: {
            type: DataTypes.INTEGER,
            allowNull: true,
            field: 'batch_year'
        },
        createdAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
            field: 'created_at'
        },
        updatedAt: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: sequelize.literal('CURRENT_TIMESTAMP'),
            field: 'updated_at'
        },
        createdBy: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'created_by',
            references: {
                model: users,
                key: 'user_id'
            }
        },
        deletedAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'deleted_at'
        },
    },
    {
        tableName: 'students',
        timestamps: true,
        paranoid: true
    }
);

studentModel.beforeValidate(async (student, options) => {
    if (student.studyBatchId == null && student.batchId != null) {
        student.studyBatchId = student.batchId;
    }
    if (!student.batchYear && student.classSectionTermId) {
        const cst = await sequelize.models.class_section_term.findByPk(student.classSectionTermId, {
            include: [{ model: sequelize.models.class_sections, as: 'classSection' }],
            transaction: options?.transaction
        });
        
        if (cst && cst.classSection) {
            const year = cst.classSection.year || 1;
            student.batchYear = 2026 - (year - 1);
        } else {
            student.batchYear = 2026;
        }
    } else if (!student.batchYear) {
        student.batchYear = 2026;
    }
});

studentModel.scopeConfig = { university: true, institute: true, academicYear: false };

export default studentModel;
