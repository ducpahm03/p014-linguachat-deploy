import { useState, useEffect, useContext } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import { api } from '../../services/api';
import { getUiStrings } from '../../lib/i18n';

const BUDGET_LIMIT_USD = 50;

export default function RightSidebar({ glossary, setGlossary, role, toast, aiOn }) {
  const ctx = useContext(AppCtx);
  const ui = getUiStrings(ctx?.me?.lang);
  const admin = role === 'admin';
  const [tab, setTab] = useState('gloss');
  const [en, setEn] = useState('');
  const [vi, setVi] = useState('');
  const [domain, setDomain] = useState('AUTOMOTIVE');
  const [domainFilter, setDomainFilter] = useState('ALL');
  const [editingId, setEditingId] = useState(null);
  const [editDef, setEditDef] = useState('');
  const [metrics, setMetrics] = useState(null);
  const [metricsLoading, setMetricsLoading] = useState(false);

  // Reset tab về Từ điển nếu không phải Admin
  useEffect(() => {
    if (!admin && tab !== 'gloss') setTab('gloss');
  }, [admin, tab]);

  // Nối dữ liệu thật GET /api/v1/admin/metrics khi Admin mở tab Thống kê
  useEffect(() => {
    if (!admin || tab !== 'stats') return;
    let cancelled = false;
    setMetricsLoading(true);
    api.admin
      .getMetrics('7d')
      .then((data) => {
        if (!cancelled) setMetrics(data);
      })
      .catch(() => {
        if (!cancelled) setMetrics(null);
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [admin, tab]);

  const add = async () => {
    if (!en.trim() || !vi.trim()) return;
    const termPayload = { en: en.trim(), vi: vi.trim(), domain };
    try {
      const res = await api.glossary.add(termPayload);
      const newTerm = {
        ...termPayload,
        id: res?.id,
        definition: res?.definition || `${termPayload.en} - ${termPayload.vi}`,
      };
      setGlossary([newTerm, ...glossary]);
      setEn('');
      setVi('');
      toast('Đã thêm từ mới vào từ điển.');
    } catch (err) {
      toast(err?.message || 'Không thể thêm thuật ngữ.');
    }
  };

  const saveGlossaryEdit = async (g) => {
    try {
      const updated = await api.glossary.update(g.id, { definition: editDef.trim() });
      setGlossary(
        glossary.map((item) =>
          item.id === g.id ? { ...item, definition: updated?.definition ?? editDef.trim() } : item,
        ),
      );
      setEditingId(null);
      toast('Đã cập nhật từ điển.');
    } catch (err) {
      toast(err?.message || 'Cập nhật thất bại.');
    }
  };

  const filteredGlossary = glossary.filter((g) => domainFilter === 'ALL' || g.domain === domainFilter);

  const stat = (l, v) => (
    <div className="bg-white border border-slate-200 rounded-xl p-3">
      <div className="text-base font-bold text-slate-800">{v}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{l}</div>
    </div>
  );

  const totalCost = Number(metrics?.total_cost_usd ?? 0);
  const budgetPct = Math.min(100, Math.round((totalCost / BUDGET_LIMIT_USD) * 1000) / 10);

  return (
    <aside
      className="w-[300px] flex-col h-full flex-shrink-0 hidden lg:flex transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderLeft: '1px solid var(--border-main)' }}
    >
      <div
        className="h-16 flex items-center px-5 gap-2 font-bold text-sm shrink-0"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderBottom: '1px solid var(--border-main)',
          color: 'var(--text-primary)',
        }}
      >
        <i className="fa-solid fa-wand-magic-sparkles text-blue-600"></i>
        <span>{admin ? ui.assistTitle : ui.tabGlossary}</span>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
          <span className={`w-2 h-2 rounded-full ${aiOn ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
          {aiOn ? ui.statusOn : ui.statusOff}
        </span>
      </div>

      {/* Chỉ Admin có 2 tab thật: Từ điển & Thống kê. User thường xem thẳng Từ điển */}
      {admin && (
        <div
          className="flex text-xs font-semibold shrink-0"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderBottom: '1px solid var(--border-main)' }}
        >
          {[
            ['gloss', ui.tabGlossary],
            ['stats', ui.tabStats],
          ].map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`flex-1 py-2.5 border-b-2 transition ${
                tab === k ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Glossary view (Admin: CRUD, Member: Read-only) */}
        {tab === 'gloss' && (
          <>
            {admin && (
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-600">{ui.addTermTitle}</div>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5"
                >
                  <option value="AUTOMOTIVE">{ui.domainAuto}</option>
                  <option value="REAL_ESTATE">{ui.domainRealEstate}</option>
                  <option value="GENERAL">{ui.domainGeneral}</option>
                </select>
                <input
                  value={en}
                  onChange={(e) => setEn(e.target.value)}
                  placeholder={ui.termEnPlaceholder}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500"
                />
                <input
                  value={vi}
                  onChange={(e) => setVi(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && add()}
                  placeholder={ui.termViPlaceholder}
                  className="w-full text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500"
                />
                <button
                  onClick={add}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-1.5 rounded-lg"
                >
                  {ui.addTermBtn}
                </button>
              </div>
            )}

            <div className="flex gap-1 text-[10px] font-semibold">
              {['ALL', 'AUTOMOTIVE', 'REAL_ESTATE', 'GENERAL'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDomainFilter(d)}
                  className={`flex-1 py-1 rounded border transition ${
                    domainFilter === d
                      ? 'bg-blue-50 border-blue-400 text-blue-700'
                      : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                >
                  {d === 'ALL'
                    ? ui.filterAll
                    : d === 'AUTOMOTIVE'
                      ? ui.domainAuto
                      : d === 'REAL_ESTATE'
                        ? ui.domainRealEstate
                        : ui.domainGeneral}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {filteredGlossary.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-400">{ui.emptyGlossary}</div>
              )}
              {filteredGlossary.map((g, i) => (
                <div
                  key={g.id || g.en + i}
                  className="p-3 border-b border-slate-100 last:border-0 space-y-1.5 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-800">{g.en}</div>
                      <div className="text-xs text-blue-600 mt-0.5">{g.vi}</div>
                      {g.definition && <div className="text-[11px] text-slate-400 mt-0.5">{g.definition}</div>}
                    </div>
                    {admin ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(g.id);
                            setEditDef(g.definition || '');
                          }}
                          className="text-slate-300 hover:text-blue-600 opacity-0 group-hover:opacity-100"
                          title="Sửa mô tả"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            api.glossary
                              .remove(g)
                              .then(() => {
                                setGlossary(glossary.filter((item) => item.id !== g.id));
                                toast('Đã xóa thuật ngữ.');
                              })
                              .catch((err) => toast(err?.message || 'Chưa xóa được trên máy chủ.'));
                          }}
                          className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100"
                          title="Xóa"
                        >
                          <i className="fa-solid fa-trash-can text-xs"></i>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-medium border border-slate-200 shrink-0">
                        {g.domain === 'AUTOMOTIVE'
                          ? ui.domainAuto
                          : g.domain === 'REAL_ESTATE'
                            ? ui.domainRealEstate
                            : ui.domainGeneral}
                      </span>
                    )}
                  </div>
                  {admin && editingId === g.id && (
                    <div className="flex gap-1 pt-1">
                      <input
                        value={editDef}
                        onChange={(e) => setEditDef(e.target.value)}
                        placeholder="Mô tả..."
                        className="flex-1 text-xs border border-slate-300 rounded px-2 py-1"
                      />
                      <button
                        type="button"
                        onClick={() => saveGlossaryEdit(g)}
                        className="px-2 py-1 bg-blue-600 text-white text-xs rounded"
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2 py-1 text-slate-500 text-xs rounded hover:bg-slate-100"
                      >
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Real Admin Stats tab (wired to GET /api/v1/admin/metrics) */}
        {admin && tab === 'stats' && (
          <>
            {metricsLoading ? (
              <div className="text-xs text-slate-400 text-center py-8">Đang tải số liệu thực tế...</div>
            ) : !metrics ? (
              <div className="text-xs text-slate-400 text-center py-8">Chưa có dữ liệu thống kê.</div>
            ) : (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-3">
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-semibold text-slate-700">Ngân sách AI (50 USD)</span>
                    <span className="text-blue-600 font-semibold">{budgetPct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${budgetPct >= 80 ? 'bg-amber-500' : 'bg-blue-600'}`}
                      style={{ width: `${Math.max(budgetPct, totalCost > 0 ? 2 : 0)}%` }}
                    ></div>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">
                    Đã dùng: <b>${totalCost.toFixed(4)}</b> / ${BUDGET_LIMIT_USD.toFixed(2)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {stat('Tổng tin nhắn (7d)', metrics.total_messages ?? 0)}
                  {stat('Độ trễ P95', `${metrics.latency_p95_ms ?? 0}ms`)}
                  {stat('Tỷ lệ Cache', `${Math.round((metrics.cache_hit_rate ?? 0) * 100)}%`)}
                  {stat('Đánh giá TB', metrics.avg_rating != null ? `${Number(metrics.avg_rating).toFixed(1)} / 5` : '—')}
                  {stat('Điểm BLEU', metrics.latest_bleu != null ? Number(metrics.latest_bleu).toFixed(2) : '—')}
                  {stat('Chi phí (7d)', `$${totalCost.toFixed(4)}`)}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
