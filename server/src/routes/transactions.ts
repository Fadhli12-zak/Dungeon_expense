import { Router, Response } from 'express';
import { z } from 'zod';
import { eq, and, or, gte, lte, desc } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db } from '../db/index.js';
import { transactions, categories, wallets } from '../db/schema.js';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth.js';

export const transactionsRouter = Router();
transactionsRouter.use(authenticateToken);

const toWallets = alias(wallets, 'to_wallets');

const transactionSchema = z.object({
  walletId: z.string().uuid(),
  toWalletId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().positive(),
  type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER']),
  date: z.string().or(z.date()).optional(),
  note: z.string().max(500).optional().nullable(),
});

transactionsRouter.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { walletId, startDate, endDate, type, categoryId, limit = '100', offset = '0' } = req.query;

    const conditions: any[] = [eq(transactions.userId, userId)];

    if (walletId && typeof walletId === 'string' && walletId !== 'null' && walletId !== 'undefined') {
      conditions.push(or(eq(transactions.walletId, walletId), eq(transactions.toWalletId, walletId)));
    }

    if (type && (type === 'EXPENSE' || type === 'INCOME' || type === 'TRANSFER')) {
      conditions.push(eq(transactions.type, type as string));
    }

    if (categoryId && typeof categoryId === 'string') {
      conditions.push(eq(transactions.categoryId, categoryId));
    }

    if (startDate && typeof startDate === 'string') {
      conditions.push(gte(transactions.date, new Date(startDate)));
    }

    if (endDate && typeof endDate === 'string') {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      conditions.push(lte(transactions.date, end));
    }

    const items = await db
      .select({
        id: transactions.id,
        userId: transactions.userId,
        walletId: transactions.walletId,
        toWalletId: transactions.toWalletId,
        categoryId: transactions.categoryId,
        amount: transactions.amount,
        type: transactions.type,
        date: transactions.date,
        note: transactions.note,
        wallet: {
          id: wallets.id,
          name: wallets.name,
          color: wallets.color,
          icon: wallets.icon,
        },
        toWallet: {
          id: toWallets.id,
          name: toWallets.name,
          color: toWallets.color,
          icon: toWallets.icon,
        },
        category: {
          id: categories.id,
          name: categories.name,
          color: categories.color,
          icon: categories.icon,
        },
      })
      .from(transactions)
      .leftJoin(wallets, eq(transactions.walletId, wallets.id))
      .leftJoin(toWallets, eq(transactions.toWalletId, toWallets.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(desc(transactions.date), desc(transactions.id))
      .limit(Number(limit))
      .offset(Number(offset));

    return res.json(items);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Gagal memuat transaksi' });
  }
});

transactionsRouter.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parse = transactionSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: 'Data transaksi tidak valid', details: parse.error.format() });
    }

    const userId = req.user!.userId;
    const { walletId, toWalletId, amount, type, categoryId, date, note } = parse.data;

    // Verify source wallet
    const wallet = await db.query.wallets.findFirst({
      where: and(eq(wallets.id, walletId), eq(wallets.userId, userId)),
    });
    if (!wallet) {
      return res.status(404).json({ error: 'Dompet asal tidak valid' });
    }

    if (type === 'TRANSFER') {
      if (!toWalletId) {
        return res.status(400).json({ error: 'Dompet tujuan wajib dipilih untuk transfer' });
      }
      if (toWalletId === walletId) {
        return res.status(400).json({ error: 'Dompet asal dan dompet tujuan tidak boleh sama' });
      }
      const destWallet = await db.query.wallets.findFirst({
        where: and(eq(wallets.id, toWalletId), eq(wallets.userId, userId)),
      });
      if (!destWallet) {
        return res.status(404).json({ error: 'Dompet tujuan tidak valid' });
      }
    }

    const [created] = await db
      .insert(transactions)
      .values({
        userId,
        walletId,
        toWalletId: type === 'TRANSFER' ? toWalletId || null : null,
        categoryId: type === 'TRANSFER' ? null : categoryId || null,
        amount: amount.toString(),
        type,
        date: date ? new Date(date) : new Date(),
        note: note || null,
      })
      .returning();

    return res.status(201).json(created);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Gagal membuat transaksi' });
  }
});

transactionsRouter.put('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parse = transactionSchema.partial().safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: 'Data transaksi tidak valid' });
    }

    const userId = req.user!.userId;
    const id = req.params.id;
    const data: any = { ...parse.data };

    if (data.type === 'TRANSFER') {
      if (!data.toWalletId) {
        return res.status(400).json({ error: 'Dompet tujuan wajib dipilih untuk transfer' });
      }
      if (data.walletId && data.toWalletId === data.walletId) {
        return res.status(400).json({ error: 'Dompet asal dan dompet tujuan tidak boleh sama' });
      }
      const destWallet = await db.query.wallets.findFirst({
        where: and(eq(wallets.id, data.toWalletId), eq(wallets.userId, userId)),
      });
      if (!destWallet) {
        return res.status(404).json({ error: 'Dompet tujuan tidak valid' });
      }
      data.categoryId = null;
    } else if (data.type === 'EXPENSE' || data.type === 'INCOME') {
      data.toWalletId = null;
    }

    if (data.amount !== undefined) {
      data.amount = data.amount.toString();
    }
    if (data.date !== undefined) {
      data.date = new Date(data.date);
    }

    const [updated] = await db
      .update(transactions)
      .set(data)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Transaksi tidak ditemukan' });
    }

    return res.json(updated);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Gagal mengubah transaksi' });
  }
});

transactionsRouter.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const id = req.params.id;

    const [deleted] = await db
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
      .returning();

    if (!deleted) {
      return res.status(404).json({ error: 'Transaksi tidak ditemukan' });
    }

    return res.json({ message: 'Transaksi berhasil dihapus', deleted });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Gagal menghapus transaksi' });
  }
});
