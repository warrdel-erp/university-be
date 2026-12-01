import * as model from '../../../models/index.js';
import { scoped } from '../../../utility/scoped.js';

const excludeMeta = ['createdAt', 'updatedAt', 'deletedAt', 'createdBy', 'updatedBy'];

export async function getAccountById(accountId, options = {}) {
    return await scoped(model.accountModel).findOne({
        where: { accountId },
        attributes: { exclude: excludeMeta },
        ...options,
    });
}

/** Default parent account when FE does not send accountId (seed: Academics, else first account). */
export async function resolveDefaultAccountId(options = {}) {
    const academics = await model.accountModel.findOne({
        where: { accountName: 'Academics' },
        attributes: ['accountId'],
        order: [['accountId', 'ASC']],
        raw: true,
        ...options,
    });
    if (academics?.accountId) {
        return academics.accountId;
    }

    const first = await model.accountModel.findOne({
        attributes: ['accountId'],
        order: [['accountId', 'ASC']],
        raw: true,
        ...options,
    });
    if (!first?.accountId) {
        throw new Error('No account found. Create an account or pass accountId.');
    }
    return first.accountId;
}

export async function addSubAccount(SubAccountData, options = {}) {
    try {
        return await scoped(model.subAccountModel).create(SubAccountData, options);
    } catch (error) {
        console.error('Error in add SubAccount :', error);
        throw error;
    }
}

export async function getSubAccountDetails() {
    try {
        return await scoped(model.subAccountModel).findAll({
            attributes: { exclude: excludeMeta },
            include: [
                {
                    model: model.accountModel,
                    as: 'accountDetail',
                    attributes: { exclude: excludeMeta },
                },
            ],
        });
    } catch (error) {
        console.error('Error fetching SubAccount details:', error);
        throw error;
    }
}

export async function getSingleSubAccountDetails(subAccountId) {
    try {
        return await scoped(model.subAccountModel).findOne({
            attributes: { exclude: excludeMeta },
            where: { subAccountId },
            include: [
                {
                    model: model.accountModel,
                    as: 'accountDetail',
                    attributes: { exclude: excludeMeta },
                },
            ],
        });
    } catch (error) {
        console.error('Error fetching SubAccount details:', error);
        throw error;
    }
}

export async function deleteSubAccount(subAccountId, options = {}) {
    const existing = await scoped(model.subAccountModel).findOne({
        where: { subAccountId },
        attributes: ['subAccountId'],
        ...options,
    });
    if (!existing) {
        return false;
    }

    const deleted = await scoped(model.subAccountModel).destroy({ where: { subAccountId }, ...options });
    return deleted > 0;
}

export async function updateSubAccount(subAccountId, SubAccountData, options = {}) {
    try {
        const existing = await scoped(model.subAccountModel).findOne({
            where: { subAccountId },
            attributes: ['subAccountId'],
            ...options,
        });
        if (!existing) {
            return false;
        }

        await scoped(model.subAccountModel).update(SubAccountData, {
            where: { subAccountId },
            ...options,
        });
        return true;
    } catch (error) {
        console.error(`Error updating SubAccount creation ${subAccountId}:`, error);
        throw error;
    }
}

/** Accounts linked to sub_accounts in the active university + institute. */
export async function getAllAccount() {
    try {
        const subAccounts = await scoped(model.subAccountModel).findAll({
            attributes: ['accountId'],
            include: [
                {
                    model: model.accountModel,
                    as: 'accountDetail',
                    attributes: { exclude: excludeMeta },
                    required: true,
                },
            ],
        });

        const accountsById = new Map();
        for (const row of subAccounts) {
            const account = row.accountDetail;
            if (account && !accountsById.has(account.accountId)) {
                accountsById.set(account.accountId, account);
            }
        }
        return [...accountsById.values()];
    } catch (error) {
        console.error('Error fetching account details:', error);
        throw error;
    }
}
