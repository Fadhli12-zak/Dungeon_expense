import React, { useState, useEffect, useMemo } from "react";
import { api } from "../services/api";
import { useWallet } from "../context/WalletContext";
import { useTheme } from "../context/ThemeContext";
import { useAlert } from "../context/AlertContext";
import { useLanguage } from "../context/LanguageContext";
import { Transaction, Category } from "../types";
import {
  formatCurrency,
  exportToExcel,
  exportToCSV,
  exportToPDF,
} from "../utils/export";
import {
  formatNominalInput,
  formatNominalFromDecimal,
  parseNominalRaw,
  validateBVAAmount,
} from "../utils/numberFormat";
import { RetroIcon } from "../components/RetroIcon";
import {
  Plus,
  FileSpreadsheet,
  FileText,
  Trash2,
  Edit2,
  Search,
  Download,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Calendar,
  ArrowLeftRight,
} from "lucide-react";

const getMonthDateRange = (year: number, month: number) => {
  const m = String(month + 1).padStart(2, "0");
  const lastDay = String(new Date(year, month + 1, 0).getDate()).padStart(2, "0");
  return {
    start: `${year}-${m}-01`,
    end: `${year}-${m}-${lastDay}`,
  };
};

const getQuickDate = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getTransactionISO = (dateStr: string): string => {
  const now = new Date();
  const [y, m, d] = dateStr.split("-").map(Number);
  const txDate = new Date(
    y,
    m - 1,
    d,
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    now.getMilliseconds(),
  );
  return txDate.toISOString();
};

export const Transactions: React.FC = () => {
  const { wallets, activeWalletId, refreshWallets } = useWallet();
  const { syncTheme } = useTheme();
  const { showAlert, showConfirm } = useAlert();
  const { t, language } = useLanguage();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Month Switcher (default: current month; null = All Months)
  const [selectedMonth, setSelectedMonth] = useState<{
    year: number;
    month: number;
  } | null>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Filters
  const [walletFilter, setWalletFilter] = useState<string>(
    activeWalletId || "",
  );
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const handlePrevMonth = () => {
    setStartDate("");
    setEndDate("");
    setSelectedMonth((prev) => {
      const base = prev || {
        year: new Date().getFullYear(),
        month: new Date().getMonth(),
      };
      if (base.month === 0) return { year: base.year - 1, month: 11 };
      return { year: base.year, month: base.month - 1 };
    });
  };

  const handleNextMonth = () => {
    setStartDate("");
    setEndDate("");
    setSelectedMonth((prev) => {
      const base = prev || {
        year: new Date().getFullYear(),
        month: new Date().getMonth(),
      };
      if (base.month === 11) return { year: base.year + 1, month: 0 };
      return { year: base.year, month: base.month + 1 };
    });
  };

  const handleCurrentMonth = () => {
    const now = new Date();
    setStartDate("");
    setEndDate("");
    setSelectedMonth({ year: now.getFullYear(), month: now.getMonth() });
  };

  const handleAllMonths = () => {
    setStartDate("");
    setEndDate("");
    setSelectedMonth(null);
  };

  const nowDate = new Date();
  const isCurrentMonth =
    selectedMonth !== null &&
    selectedMonth.year === nowDate.getFullYear() &&
    selectedMonth.month === nowDate.getMonth();

  const selectedMonthLabel = useMemo(() => {
    if (!selectedMonth) {
      return language === "en" ? "ALL MONTHS" : "SEMUA BULAN";
    }
    const locale = language === "en" ? "en-US" : "id-ID";
    return new Date(selectedMonth.year, selectedMonth.month, 1)
      .toLocaleDateString(locale, { month: "long", year: "numeric" })
      .toUpperCase();
  }, [selectedMonth, language]);

  // Sync wallet filter when global activeWalletId changes
  useEffect(() => {
    setWalletFilter(activeWalletId || "");
  }, [activeWalletId]);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formWalletId, setFormWalletId] = useState("");
  const [formToWalletId, setFormToWalletId] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formType, setFormType] = useState<"EXPENSE" | "INCOME" | "TRANSFER">("EXPENSE");
  const [formCategoryId, setFormCategoryId] = useState("");
  const [formDate, setFormDate] = useState(getQuickDate(0));
  const [formNote, setFormNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchTransactions = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (walletFilter) params.append("walletId", walletFilter);
      if (typeFilter) params.append("type", typeFilter);
      if (categoryFilter) params.append("categoryId", categoryFilter);

      const hasCustomRange = Boolean(startDate || endDate);
      if (hasCustomRange) {
        if (startDate) params.append("startDate", startDate);
        if (endDate) params.append("endDate", endDate);
      } else if (selectedMonth) {
        const range = getMonthDateRange(selectedMonth.year, selectedMonth.month);
        params.append("startDate", range.start);
        params.append("endDate", range.end);
        params.append("limit", "500");
      }

      const catWalletQuery = walletFilter ? `?walletId=${walletFilter}` : "";

      const [txRes, catRes] = await Promise.all([
        api.get<Transaction[]>(`/transactions?${params.toString()}`),
        api.get<Category[]>(`/categories${catWalletQuery}`),
      ]);

      setTransactions(txRes);
      setCategories(catRes);
    } catch (err: any) {
      console.error("Error fetching transactions:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, [walletFilter, typeFilter, categoryFilter, startDate, endDate, selectedMonth]);

  const handleOpenAddModal = () => {
    const defaultFrom = walletFilter || wallets[0]?.id || "";
    const defaultTo = wallets.find((w) => w.id !== defaultFrom)?.id || "";
    setEditingId(null);
    setFormWalletId(defaultFrom);
    setFormToWalletId(defaultTo);
    setFormAmount("");
    setFormType("EXPENSE");
    setFormCategoryId("");
    setFormDate(getQuickDate(0));
    setFormNote("");
    setModalOpen(true);
  };

  const handleOpenEditModal = (t: Transaction) => {
    setEditingId(t.id);
    setFormWalletId(t.walletId);
    setFormToWalletId(
      t.toWalletId || wallets.find((w) => w.id !== t.walletId)?.id || "",
    );
    setFormAmount(formatNominalFromDecimal(t.amount));
    setFormType(t.type);
    setFormCategoryId(t.categoryId || "");

    // Parse local date safely without UTC offset shift
    const txDate = new Date(t.date);
    const year = txDate.getFullYear();
    const month = String(txDate.getMonth() + 1).padStart(2, "0");
    const day = String(txDate.getDate()).padStart(2, "0");
    setFormDate(`${year}-${month}-${day}`);

    setFormNote(t.note || "");
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmount = parseNominalRaw(formAmount);
    const bva = validateBVAAmount(rawAmount);
    if (!bva.valid) {
      showAlert({
        title: "VALIDASI NOMINAL (BVA)",
        message: bva.message || "Nominal tidak valid.",
        type: "error",
      });
      return;
    }

    if (!formWalletId) {
      showAlert("Pilih wallet tujuan transaksi.");
      return;
    }

    if (formType === "TRANSFER") {
      if (wallets.length < 2) {
        showAlert({
          title: "DOMPET TIDAK CUKUP",
          message: "Kamu perlu minimal 2 dompet untuk melakukan transfer dana.",
          type: "error",
        });
        return;
      }
      if (!formToWalletId || formToWalletId === formWalletId) {
        showAlert({
          title: "DOMPET TUJUAN TIDAK VALID",
          message: "Pilih dompet tujuan yang berbeda dari dompet asal.",
          type: "error",
        });
        return;
      }
    }

    try {
      setSubmitting(true);
      const payload = {
        walletId: formWalletId,
        toWalletId: formType === "TRANSFER" ? formToWalletId : null,
        amount: rawAmount,
        type: formType,
        categoryId: formType === "TRANSFER" ? null : formCategoryId || null,
        date: getTransactionISO(formDate),
        note: formNote.trim() || null,
      };

      if (editingId) {
        await api.put(`/transactions/${editingId}`, payload);
      } else {
        await api.post("/transactions", payload);
      }

      if (walletFilter && walletFilter !== formWalletId) {
        setWalletFilter(formWalletId);
      }

      if (selectedMonth && formDate) {
        const [y, m] = formDate.split("-").map(Number);
        if (y && m && (selectedMonth.year !== y || selectedMonth.month !== m - 1)) {
          setSelectedMonth({ year: y, month: m - 1 });
        }
      }

      setModalOpen(false);

      showAlert({
        title: editingId ? "TRANSAKSI DIUPDATE" : "TRANSAKSI DICATAT",
        message: `Transaksi sebesar Rp ${formatNominalInput(rawAmount)} berhasil disimpan!`,
        type: "success",
      });

      // Refresh list, wallet balances, and financial theme in background
      void Promise.all([
        fetchTransactions(),
        refreshWallets(),
        syncTheme(),
      ]);
    } catch (err: any) {
      showAlert({
        title: "GAGAL MENYIMPAN TRANSAKSI",
        message: err.message || "Gagal menyimpan transaksi.",
        type: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id: string, amount: string | number, type: string) => {
    showConfirm({
      title: "HAPUS TRANSAKSI",
      message: `Hapus transaksi ${type === "EXPENSE" ? "pengeluaran" : "pemasukan"} sebesar ${formatCurrency(amount)}?`,
      confirmLabel: "HAPUS",
      cancelLabel: "BATAL",
      onConfirm: async () => {
        try {
          await api.delete(`/transactions/${id}`);
          setTransactions((prev) => prev.filter((t) => t.id !== id));
          showAlert({
            title: "TRANSAKSI DIHAPUS",
            message: "Transaksi telah berhasil dihapus dari catatan.",
            type: "success",
          });
          void Promise.all([refreshWallets(), syncTheme()]);
        } catch (err: any) {
          showAlert({
            title: "GAGAL MENGHAPUS",
            message: err.message || "Gagal menghapus transaksi.",
            type: "error",
          });
        }
      },
    });
  };

  const filteredTransactions = transactions.filter((t) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    const catName = t.category?.name?.toLowerCase() || "";
    const walletName = t.wallet?.name?.toLowerCase() || "";
    const note = t.note?.toLowerCase() || "";
    return (
      catName.includes(query) ||
      note.includes(query) ||
      walletName.includes(query)
    );
  });

  const totalFilteredIncome = filteredTransactions
    .filter((t) => t.type === "INCOME")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const totalFilteredExpense = filteredTransactions
    .filter((t) => t.type === "EXPENSE")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const netFilteredTotal = totalFilteredIncome - totalFilteredExpense;

  const [collapsedMonths, setCollapsedMonths] = useState<Record<string, boolean>>({});

  const toggleMonth = (monthKey: string) => {
    setCollapsedMonths((prev) => ({ ...prev, [monthKey]: !prev[monthKey] }));
  };

  // Group filtered transactions by Month (YYYY-MM) -> Day (YYYY-MM-DD)
  const groupedByMonth = useMemo(() => {
    const locale = language === "en" ? "en-US" : "id-ID";
    const sorted = [...filteredTransactions].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );

    interface DayGroup {
      dayKey: string;
      shortDate: string;
      weekday: string;
      totalIncome: number;
      totalExpense: number;
      net: number;
      items: Transaction[];
    }

    interface MonthGroup {
      monthKey: string;
      monthLabel: string;
      totalIncome: number;
      totalExpense: number;
      net: number;
      count: number;
      days: DayGroup[];
    }

    const monthMap = new Map<string, MonthGroup & { dayMap: Map<string, DayGroup> }>();

    for (const tx of sorted) {
      const dt = new Date(tx.date);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const d = String(dt.getDate()).padStart(2, "0");
      const monthKey = `${y}-${m}`;
      const dayKey = `${y}-${m}-${d}`;
      const amount = Number(tx.amount || 0);

      let monthGroup = monthMap.get(monthKey);
      if (!monthGroup) {
        const monthLabel = dt
          .toLocaleDateString(locale, { month: "long", year: "numeric" })
          .toUpperCase();
        monthGroup = {
          monthKey,
          monthLabel,
          totalIncome: 0,
          totalExpense: 0,
          net: 0,
          count: 0,
          days: [],
          dayMap: new Map(),
        };
        monthMap.set(monthKey, monthGroup);
      }

      if (tx.type === "INCOME") {
        monthGroup.totalIncome += amount;
      } else if (tx.type === "EXPENSE") {
        monthGroup.totalExpense += amount;
      }
      monthGroup.net = monthGroup.totalIncome - monthGroup.totalExpense;
      monthGroup.count += 1;

      let dayGroup = monthGroup.dayMap.get(dayKey);
      if (!dayGroup) {
        const shortDate = dt.toLocaleDateString(locale, {
          month: "short",
          day: "numeric",
        });
        const weekday = dt.toLocaleDateString(locale, { weekday: "long" });
        dayGroup = {
          dayKey,
          shortDate,
          weekday,
          totalIncome: 0,
          totalExpense: 0,
          net: 0,
          items: [],
        };
        monthGroup.dayMap.set(dayKey, dayGroup);
        monthGroup.days.push(dayGroup);
      }

      if (tx.type === "INCOME") {
        dayGroup.totalIncome += amount;
      } else if (tx.type === "EXPENSE") {
        dayGroup.totalExpense += amount;
      }
      dayGroup.net = dayGroup.totalIncome - dayGroup.totalExpense;
      dayGroup.items.push(tx);
    }

    return Array.from(monthMap.values());
  }, [filteredTransactions, language]);

  const availableCategoriesForForm = categories.filter(
    (c) => c.walletId === formWalletId && c.type === formType,
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header & Export Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 sm:p-4 retro-box">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-pixel text-xs sm:text-base text-[var(--text-primary)]">
              {t("transactions_title")}
            </h1>
            <span className="retro-badge text-[7px] bg-[var(--bg-card-subtle)]">
              {filteredTransactions.length} LOGS
            </span>
          </div>
          <p className="font-arcade text-sm sm:text-base text-[var(--text-muted)] mt-0.5">
            {t("transactions_sub")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Export Buttons */}
          <div className="inline-flex border-2 border-[var(--border-color)] bg-[var(--bg-card-subtle)] p-0.5">
            <button
              onClick={() => exportToExcel(filteredTransactions)}
              className="px-2 py-1 font-pixel text-[8px] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)] transition flex items-center gap-1 text-[var(--text-primary)]"
              title="Download Excel (.xlsx)"
            >
              <FileSpreadsheet className="h-3 w-3 text-emerald-600" />
              <span>[XLSX]</span>
            </button>
            <button
              onClick={() => exportToCSV(filteredTransactions)}
              className="px-2 py-1 font-pixel text-[8px] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)] transition flex items-center gap-1 text-[var(--text-primary)] border-l border-r border-[var(--border-color)]"
              title="Download CSV"
            >
              <Download className="h-3 w-3 text-sky-600" />
              <span>[CSV]</span>
            </button>
            <button
              onClick={() => exportToPDF(filteredTransactions)}
              className="px-2 py-1 font-pixel text-[8px] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)] transition flex items-center gap-1 text-[var(--text-primary)]"
              title="Download PDF"
            >
              <FileText className="h-3 w-3 text-red-600" />
              <span>[PDF]</span>
            </button>
          </div>

          <button
            onClick={handleOpenAddModal}
            className="retro-btn text-[9px] py-1.5 px-3"
          >
            <Plus className="h-3.5 w-3.5" />{t("btn_new_transaction")}
          </button>
        </div>
      </div>

      {/* Month Switcher Bar (< MONTH YEAR > + Quick Toggles) */}
      <div className="retro-box p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="retro-btn p-1.5 sm:p-2"
            title={language === "en" ? "Previous Month" : "Bulan Sebelumnya"}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <div className="min-w-[155px] sm:min-w-[190px] text-center px-2 py-1 border-2 border-[var(--border-color)] bg-[var(--bg-card-subtle)] font-pixel text-[9px] sm:text-[10px] text-[var(--text-primary)] flex items-center justify-center gap-1.5">
            <Calendar className="h-3 w-3 shrink-0" />
            <span>{selectedMonthLabel}</span>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            className="retro-btn p-1.5 sm:p-2"
            title={language === "en" ? "Next Month" : "Bulan Berikutnya"}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCurrentMonth}
            className={`px-2.5 py-1.5 font-pixel text-[8px] border-2 border-[var(--border-color)] transition ${
              isCurrentMonth && !startDate && !endDate
                ? "bg-[var(--accent-color)] text-[var(--accent-text)] font-bold"
                : "bg-[var(--bg-card-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)]"
            }`}
          >
            {language === "en" ? "THIS MONTH" : "BULAN INI"}
          </button>
          <button
            type="button"
            onClick={handleAllMonths}
            className={`px-2.5 py-1.5 font-pixel text-[8px] border-2 border-[var(--border-color)] transition ${
              selectedMonth === null && !startDate && !endDate
                ? "bg-[var(--accent-color)] text-[var(--accent-text)] font-bold"
                : "bg-[var(--bg-card-subtle)] text-[var(--text-primary)] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)]"
            }`}
          >
            {language === "en" ? "ALL" : "SEMUA"}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="retro-box p-3.5 flex flex-wrap items-center gap-2.5">
        {/* Search Input */}
        <div className="flex flex-1 min-w-[170px] w-full sm:w-auto border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
          <span className="px-2.5 py-1.5 bg-[var(--bg-card-subtle)] border-r-2 border-[var(--border-color)] text-[var(--text-muted)] flex items-center justify-center shrink-0 select-none">
            <Search className="h-3.5 w-3.5" />
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("filter_search_placeholder")}
            className="w-full bg-transparent px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none"
          />
        </div>

        {/* Wallet Filter */}
        <div className="relative flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)] w-full sm:w-auto">
          <select
            value={walletFilter}
            onChange={(e) => {
              setWalletFilter(e.target.value);
              setCategoryFilter("");
            }}
            className="w-full sm:w-auto appearance-none bg-transparent pl-3 pr-8 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
          >
            <option value="">{t("all_wallets")}</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <span className="absolute right-0 top-0 bottom-0 px-2 bg-[var(--bg-card-subtle)] border-l-2 border-[var(--border-color)] text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
            <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
        </div>

        {/* Type Filter */}
        <div className="relative flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)] w-full sm:w-auto">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full sm:w-auto appearance-none bg-transparent pl-3 pr-8 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
          >
            <option value="">{t("filter_all_types")}</option>
            <option value="EXPENSE">{t("opt_expense")}</option>
            <option value="INCOME">{t("opt_income")}</option>
            <option value="TRANSFER">Transfer (⇄)</option>
          </select>
          <span className="absolute right-0 top-0 bottom-0 px-2 bg-[var(--bg-card-subtle)] border-l-2 border-[var(--border-color)] text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
            <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
        </div>

        {/* Category Filter */}
        <div className="relative flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)] w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-auto appearance-none bg-transparent pl-3 pr-8 py-1.5 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
          >
            <option value="">{t("filter_all_categories")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <span className="absolute right-0 top-0 bottom-0 px-2 bg-[var(--bg-card-subtle)] border-l-2 border-[var(--border-color)] text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
            <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
          </span>
        </div>

        {/* Date Ranges */}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 font-mono text-xs w-full sm:w-auto">
          <div className="flex-1 sm:flex-initial flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
            <input
              type="date"
              value={startDate}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.();
                } catch {}
              }}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full bg-transparent py-1.5 px-2 text-xs font-mono text-[var(--text-primary)] outline-none cursor-pointer"
            />
          </div>
          <span className="text-[var(--text-muted)] font-pixel text-[7px] shrink-0">
            S/D
          </span>
          <div className="flex-1 sm:flex-initial flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
            <input
              type="date"
              value={endDate}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.();
                } catch {}
              }}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full bg-transparent py-1.5 px-2 text-xs font-mono text-[var(--text-primary)] outline-none cursor-pointer"
            />
          </div>
        </div>

        {(walletFilter ||
          typeFilter ||
          categoryFilter ||
          startDate ||
          endDate ||
          searchQuery) && (
          <button
            onClick={() => {
              setWalletFilter("");
              setTypeFilter("");
              setCategoryFilter("");
              setStartDate("");
              setEndDate("");
              setSearchQuery("");
            }}
            className="font-pixel text-[8px] text-[var(--text-muted)] hover:underline px-1.5 py-1"
          >
            [RESET]
          </button>
        )}
      </div>

      {/* Grouped Transactions List (Per Month -> Per Date) */}
      <div className="space-y-5">
        {groupedByMonth.map((month) => {
          const isCollapsed = !!collapsedMonths[month.monthKey];
          return (
            <div key={month.monthKey} className="retro-box overflow-hidden">
              {/* Month Header Banner */}
              <button
                type="button"
                onClick={() => toggleMonth(month.monthKey)}
                className="w-full px-3.5 sm:px-4 py-3 bg-[var(--accent-color)] text-[var(--accent-text)] border-b-[3px] border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-left transition hover:opacity-95"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-pixel text-[10px] sm:text-xs tracking-wide truncate">
                    {month.monthLabel}
                  </span>
                  <span className="font-pixel text-[7px] px-1.5 py-0.5 border border-current opacity-85 shrink-0">
                    {month.count} LOGS
                  </span>
                </div>

                <div className="flex items-center gap-3 font-arcade text-sm sm:text-base font-bold">
                  {month.totalIncome > 0 && (
                    <span className="text-green-500">
                      +{formatCurrency(month.totalIncome)}
                    </span>
                  )}
                  {month.totalExpense > 0 && (
                    <span className="text-red-500">
                      -{formatCurrency(month.totalExpense)}
                    </span>
                  )}
                </div>
              </button>

              {/* Days inside Month */}
              {!isCollapsed && (
                <div className="p-3 sm:p-4 space-y-5 bg-[var(--bg-card)]">
                  {month.days.map((day) => (
                    <div key={day.dayKey} className="space-y-2">
                      {/* Day Sub-Header (Date + Weekday on left, Daily Subtotal on right) */}
                      <div className="flex items-baseline justify-between gap-2 pb-1.5 border-b-2 border-dashed border-[var(--border-color)]">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="font-pixel text-[9px] sm:text-[10px] text-[var(--text-primary)] uppercase">
                            {day.shortDate}
                          </span>
                          <span className="font-mono text-[11px] sm:text-xs text-[var(--text-muted)]">
                            {day.weekday}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 font-mono text-xs font-bold shrink-0">
                          {day.net !== 0 ? (
                            <span
                              className={
                                day.net > 0 ? "text-green-600" : "text-red-600"
                              }
                            >
                              {day.net > 0 ? "+" : "-"}
                              {formatCurrency(Math.abs(day.net))}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">
                              {formatCurrency(0)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Transaction Items under this Date */}
                      <div className="space-y-2">
                        {day.items.map((tx) => (
                          <div
                            key={tx.id}
                            className="p-2.5 sm:p-3 border-2 border-[var(--border-color)] bg-[var(--bg-card-subtle)] hover:bg-[var(--bg-card)] transition flex items-center justify-between gap-2.5 shadow-[var(--glow-shadow-sm)]"
                          >
                            {/* Left: Category Icon + Note/Category + Wallet */}
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                              <div
                                className="h-9 w-9 border-2 border-[var(--border-color)] bg-[var(--bg-card)] flex items-center justify-center shrink-0 relative"
                                style={{
                                  borderColor:
                                    tx.type === "TRANSFER"
                                      ? "#0284C7"
                                      : tx.category?.color || "var(--border-color)",
                                }}
                              >
                                {tx.type === "TRANSFER" ? (
                                  <ArrowLeftRight className="h-4 w-4 text-sky-500" />
                                ) : (
                                  <RetroIcon
                                    categoryName={tx.category?.name}
                                    name={tx.category?.icon}
                                    type={tx.type}
                                    className={`h-4 w-4 ${
                                      tx.type === "EXPENSE"
                                        ? "text-red-600"
                                        : "text-green-600"
                                    }`}
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-mono text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                                    {tx.type === "TRANSFER"
                                      ? tx.note ||
                                        (language === "en"
                                          ? "Wallet Transfer"
                                          : "Pindah Dana")
                                      : tx.note ||
                                        tx.category?.name ||
                                        "Tanpa Kategori"}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  {tx.type === "TRANSFER" ? (
                                    <>
                                      <span className="font-pixel text-[6px] sm:text-[7px] px-1 py-0.5 border border-sky-500 text-sky-500 bg-sky-950/20">
                                        TRANSFER
                                      </span>
                                      <span className="retro-badge text-[6px] sm:text-[7px] py-0 px-1">
                                        {tx.wallet?.name || "Wallet"} →{" "}
                                        {tx.toWallet?.name || "Wallet"}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--text-muted)]">
                                        <span
                                          className="h-2 w-2 shrink-0 border border-[var(--border-color)]"
                                          style={{
                                            backgroundColor:
                                              tx.category?.color || "#94a3b8",
                                          }}
                                        />
                                        <span className="truncate max-w-[130px] sm:max-w-[200px]">
                                          {tx.category?.name || "Tanpa Kategori"}
                                        </span>
                                      </span>
                                      <span className="retro-badge text-[6px] sm:text-[7px] py-0 px-1">
                                        {tx.wallet?.name || "Wallet"}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right: Amount + Edit/Delete Actions */}
                            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                              <span
                                className={`font-arcade text-base sm:text-xl font-bold whitespace-nowrap ${
                                  tx.type === "TRANSFER"
                                    ? "text-sky-500"
                                    : tx.type === "EXPENSE"
                                    ? "text-red-600"
                                    : "text-green-600"
                                }`}
                              >
                                {tx.type === "TRANSFER"
                                  ? "⇄ "
                                  : tx.type === "EXPENSE"
                                  ? "-"
                                  : "+"}
                                {formatCurrency(tx.amount)}
                              </span>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => handleOpenEditModal(tx)}
                                  className="p-1 border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)] transition"
                                  title="Edit"
                                >
                                  <Edit2 className="h-3 w-3" />
                                </button>
                                <button
                                  onClick={() =>
                                    handleDelete(tx.id, tx.amount, tx.type)
                                  }
                                  className="p-1 border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--accent-color)] hover:text-[var(--accent-text)] transition"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {filteredTransactions.length === 0 && !loading && (
          <div className="retro-box px-4 py-10 text-center font-pixel text-[9px] text-[var(--text-muted)]">
            {t("empty_transactions")}
          </div>
        )}

        {/* Grand Total Summary Footer Bar */}
        {filteredTransactions.length > 0 && (
          <div className="retro-box p-3.5 sm:p-4 bg-[var(--bg-card-subtle)] flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
            <div className="flex items-center gap-2">
              <span className="retro-badge bg-[var(--accent-color)] text-[var(--accent-text)] text-[8px] py-1 px-2 font-pixel shadow-[var(--glow-shadow-sm)]">
                TOTAL
              </span>
              <span className="font-pixel text-[8px] sm:text-[9px] text-[var(--text-primary)]">
                {filteredTransactions.length} LOGS
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-5 font-mono">
              <div className="flex items-center gap-1.5">
                <span className="font-pixel text-[7px] sm:text-[8px] text-[var(--text-muted)]">
                  {t("label_in")}
                </span>
                <span className="font-arcade text-base sm:text-lg font-bold text-green-600">
                  +{formatCurrency(totalFilteredIncome)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-pixel text-[7px] sm:text-[8px] text-[var(--text-muted)]">
                  {t("label_out")}
                </span>
                <span className="font-arcade text-base sm:text-lg font-bold text-red-600">
                  -{formatCurrency(totalFilteredExpense)}
                </span>
              </div>
              <div className="flex items-center gap-1.5 pl-2 border-l-2 border-[var(--border-color)]">
                <span className="font-pixel text-[7px] sm:text-[8px] text-[var(--text-primary)] font-bold">
                  NET :
                </span>
                <span
                  className={`font-arcade text-base sm:text-lg font-bold ${
                    netFilteredTotal >= 0 ? "text-green-600" : "text-red-600"
                  }`}
                >
                  {netFilteredTotal >= 0 ? "+" : "-"}
                  {formatCurrency(Math.abs(netFilteredTotal))}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modal Add / Edit Transaction */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="retro-box max-w-md w-full p-4 sm:p-6 shadow-[var(--glow-shadow-lg)] my-auto max-h-[92vh] overflow-y-auto">
            <h3 className="font-pixel text-xs sm:text-sm text-[var(--text-primary)] mb-3 border-b-2 border-[var(--border-color)] pb-2">
              {editingId ? t("modal_edit_transaction") : t("modal_add_transaction")}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* Type Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 border-2 border-[var(--border-color)] bg-[var(--bg-card-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    setFormType("EXPENSE");
                    setFormCategoryId("");
                  }}
                  className={`py-1.5 font-pixel text-[7px] sm:text-[8px] transition ${
                    formType === "EXPENSE"
                      ? "bg-red-600 text-white font-bold shadow-[var(--glow-shadow-sm)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {t("opt_expense")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormType("INCOME");
                    setFormCategoryId("");
                  }}
                  className={`py-1.5 font-pixel text-[7px] sm:text-[8px] transition ${
                    formType === "INCOME"
                      ? "bg-green-600 text-white font-bold shadow-[var(--glow-shadow-sm)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {t("opt_income")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormType("TRANSFER");
                    setFormCategoryId("");
                    if (!formToWalletId || formToWalletId === formWalletId) {
                      const other = wallets.find((w) => w.id !== formWalletId);
                      setFormToWalletId(other?.id || "");
                    }
                  }}
                  className={`py-1.5 font-pixel text-[7px] sm:text-[8px] transition ${
                    formType === "TRANSFER"
                      ? "bg-sky-600 text-white font-bold shadow-[var(--glow-shadow-sm)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  TRANSFER (⇄)
                </button>
              </div>

              {/* Wallet Select (Source Wallet when Transfer) */}
              <div>
                <label className="block font-pixel text-[8px] text-[var(--text-muted)] mb-1 uppercase">
                  {formType === "TRANSFER"
                    ? language === "en"
                      ? "FROM WALLET"
                      : "DARI DOMPET (ASAL)"
                    : t("field_wallet")}
                </label>
                <div className="relative flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
                  <select
                    required
                    value={formWalletId}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setFormWalletId(nextFrom);
                      setFormCategoryId("");
                      if (formType === "TRANSFER" && formToWalletId === nextFrom) {
                        const other = wallets.find((w) => w.id !== nextFrom);
                        setFormToWalletId(other?.id || "");
                      }
                    }}
                    className="w-full appearance-none bg-transparent pl-3 pr-8 py-2 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} (Saldo: {formatCurrency(w.balance || 0)})
                      </option>
                    ))}
                  </select>
                  <span className="absolute right-0 top-0 bottom-0 px-2.5 bg-[var(--bg-card-subtle)] border-l-2 border-[var(--border-color)] text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
                    <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                </div>
              </div>

              {/* Destination Wallet (only when Transfer) */}
              {formType === "TRANSFER" && (
                <div>
                  <label className="block font-pixel text-[8px] text-[var(--text-muted)] mb-1 uppercase">
                    {language === "en" ? "TO WALLET" : "KE DOMPET (TUJUAN)"}
                  </label>
                  <div className="relative flex items-center border-2 border-sky-600 bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
                    <select
                      required
                      value={formToWalletId}
                      onChange={(e) => setFormToWalletId(e.target.value)}
                      className="w-full appearance-none bg-transparent pl-3 pr-8 py-2 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                    >
                      {wallets
                        .filter((w) => w.id !== formWalletId)
                        .map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} (Saldo: {formatCurrency(w.balance || 0)})
                          </option>
                        ))}
                    </select>
                    <span className="absolute right-0 top-0 bottom-0 px-2.5 bg-[var(--bg-card-subtle)] border-l-2 border-sky-600 text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
                      <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-sky-500 mt-1">
                    {language === "en"
                      ? "Transfers move balance between wallets without counting as expense or income."
                      : "Transfer memindahkan saldo antar dompet tanpa dihitung sebagai pengeluaran/pemasukan."}
                  </p>
                </div>
              )}

              {/* Tanggal Transaksi */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-pixel text-[8px] text-[var(--text-muted)] uppercase">
                    {t("field_date")}
                  </label>
                  <span className="font-arcade text-xs text-[var(--text-muted)]">
                    {t("quick_or_manual")}
                  </span>
                </div>

                {/* 3 Prominent Quick Select Buttons */}
                <div className="grid grid-cols-3 gap-1.5 mb-2">
                  <button
                    type="button"
                    onClick={() => setFormDate(getQuickDate(-1))}
                    className={`py-1.5 px-2 font-pixel text-[8px] border-2 border-[var(--border-color)] transition flex items-center justify-center gap-1 ${
                      formDate === getQuickDate(-1)
                        ? "bg-[var(--accent-color)] text-[var(--accent-text)] font-bold shadow-[var(--glow-shadow-sm)]"
                        : "bg-[var(--bg-card-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-card)]"
                    }`}
                  >
                    <span>{t("yesterday")}</span>
                    <span className="font-arcade text-xs opacity-75">(-1)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormDate(getQuickDate(0))}
                    className={`py-1.5 px-2 font-pixel text-[8px] border-2 border-[var(--border-color)] transition flex items-center justify-center gap-1 ${
                      formDate === getQuickDate(0)
                        ? "bg-[var(--accent-color)] text-[var(--accent-text)] font-bold shadow-[var(--glow-shadow-sm)]"
                        : "bg-[var(--bg-card-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-card)]"
                    }`}
                  >
                    <span>{t("today")}</span>
                    <span className="font-arcade text-xs opacity-75">(0)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormDate(getQuickDate(1))}
                    className={`py-1.5 px-2 font-pixel text-[8px] border-2 border-[var(--border-color)] transition flex items-center justify-center gap-1 ${
                      formDate === getQuickDate(1)
                        ? "bg-[var(--accent-color)] text-[var(--accent-text)] font-bold shadow-[var(--glow-shadow-sm)]"
                        : "bg-[var(--bg-card-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-card)]"
                    }`}
                  >
                    <span>{t("tomorrow")}</span>
                    <span className="font-arcade text-xs opacity-75">(+1)</span>
                  </button>
                </div>

                <div className="relative">
                  <input
                    type="date"
                    required
                    value={formDate}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker?.();
                      } catch {}
                    }}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="retro-input w-full font-mono text-xs py-1.5 cursor-pointer"
                  />
                </div>
              </div>

              {/* Nominal */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-pixel text-[8px] text-[var(--text-muted)] uppercase">
                    {t("field_amount")}
                  </label>
                  <span className="font-arcade text-xs text-[var(--text-muted)]">
                    {t("amount_format_hint")}
                  </span>
                </div>
                <div className="flex border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
                  <span className="px-3 py-2 bg-[var(--bg-card-subtle)] border-r-2 border-[var(--border-color)] font-mono text-xs font-bold text-[var(--text-primary)] select-none flex items-center shrink-0">
                    Rp
                  </span>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={formAmount}
                    onChange={(e) =>
                      setFormAmount(formatNominalInput(e.target.value))
                    }
                    placeholder="Contoh: 100.000"
                    className="w-full bg-transparent px-3 py-2 font-mono text-xs font-bold text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              {formType !== "TRANSFER" && (
                <div>
                  <label className="block font-pixel text-[8px] text-[var(--text-muted)] mb-1 uppercase">
                    {t("field_category")}
                  </label>
                  <div className="relative flex items-center border-2 border-[var(--border-color)] bg-[var(--bg-card)] shadow-[var(--glow-shadow-sm)]">
                    <select
                      value={formCategoryId}
                      onChange={(e) => setFormCategoryId(e.target.value)}
                      className="w-full appearance-none bg-transparent pl-3 pr-8 py-2 font-mono text-xs text-[var(--text-primary)] outline-none cursor-pointer"
                    >
                      <option value="">{t("no_category")}</option>
                      {availableCategoriesForForm.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <span className="absolute right-0 top-0 bottom-0 px-2.5 bg-[var(--bg-card-subtle)] border-l-2 border-[var(--border-color)] text-[var(--text-primary)] flex items-center justify-center pointer-events-none select-none">
                      <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-pixel text-[8px] text-[var(--text-muted)] mb-1 uppercase">
                  {t("field_note")}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder={t("note_placeholder")}
                  className="retro-input w-full font-mono text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t-2 border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="retro-btn text-[8px] sm:text-[9px]"
                >
                  {t("btn_cancel")}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="retro-btn-accent px-3 py-1.5 text-[8px] sm:text-[9px] disabled:opacity-60"
                >
                  {submitting
                    ? t("btn_saving")
                    : editingId
                    ? t("btn_update_transaction")
                    : t("btn_save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
