import { useState, useEffect, useCallback } from 'react';
import { api } from '../../services/api';

export default function AdminPortal({ toast, onGlossaryChanged }) {
  const [tab, setTab] = useState('metrics'); // 'metrics' | 'feedbacks' | 'users' | 'settings'
  const [range, setRange] = useState('7d');
  const [metrics, setMetrics] = useState(null);
  const [feedbacks, setFeedbacks] = useState([]);
  const [fbDomains, setFbDomains] = useState({});
  const [users, setUsers] = useState([]);
  const [languages, setLanguages] = useState([]);
  const [newLang, setNewLang] = useState({ code: '', name: '' });
  const [agentForm, setAgentForm] = useState({
    llm_model: 'gpt-4o-mini',
    context_size: 6,
    ambiguity_threshold: 0.7,
    token_budget: 50,
  });
  const [loading, setLoading] = useState(false);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.admin.getMetrics(range);
      setMetrics(data);
    } catch (err) {
      toast(err?.message || 'Không tải được thống kê.');
    } finally {
      setLoading(false);
    }
  }, [range, toast]);

  const loadFeedbacks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.admin.listFeedbacks();
      setFeedbacks(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Không tải được danh sách phản hồi.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.admin.listUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      toast(err?.message || 'Không tải được danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const [langs, cfg] = await Promise.all([api.admin.listLanguages(), api.admin.getAgentSettings()]);
      setLanguages(Array.isArray(langs) ? langs : []);
      if (cfg) {
        setAgentForm({
          llm_model: cfg.llm_model ?? 'gpt-4o-mini',
          context_size: Number(cfg.context_size ?? 6),
          ambiguity_threshold: Number(cfg.ambiguity_threshold ?? 0.7),
          token_budget: Number(cfg.token_budget ?? 50),
        });
      }
    } catch (err) {
      toast(err?.message || 'Không tải được cấu hình hệ thống.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (tab === 'metrics') loadMetrics();
    if (tab === 'feedbacks') loadFeedbacks();
    if (tab === 'users') loadUsers();
    if (tab === 'settings') loadSettings();
  }, [tab, loadMetrics, loadFeedbacks, loadUsers, loadSettings]);

  const handleReviewFeedback = async (fb, status) => {
    try {
      await api.admin.reviewFeedback(fb.id, {
        status,
        domain: fbDomains[fb.id] || 'AUTOMOTIVE',
      });
      toast(status === 'APPROVED' ? 'Đã chấp thuận phản hồi & cập nhật Glossary.' : 'Đã từ chối phản hồi.');
      loadFeedbacks();
      if (status === 'APPROVED') onGlossaryChanged?.();
    } catch (err) {
      toast(err?.message || 'Duyệt phản hồi thất bại.');
    }
  };

  const handleUpdateUser = async (u, patch) => {
    try {
      const updated = await api.admin.updateUser(u.id, patch);
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...updated } : x)));
      toast(`Đã cập nhật tài khoản ${u.email}.`);
    } catch (err) {
      toast(err?.message || 'Cập nhật tài khoản thất bại.');
    }
  };

  const handleToggleLanguage = async (lang) => {
    try {
      const updated = await api.admin.upsertLanguage({
        code: lang.code,
        name: lang.name,
        is_enabled: !lang.is_enabled,
        stt_supported: Boolean(lang.stt_supported),
      });
      setLanguages((prev) => prev.map((x) => (x.code === lang.code ? updated : x)));
      toast(`Đã ${updated.is_enabled ? 'bật' : 'tắt'} ngôn ngữ ${updated.name}.`);
    } catch (err) {
      toast(err?.message || 'Không thể thay đổi trạng thái ngôn ngữ.');
    }
  };

  const handleAddLanguage = async (e) => {
    e.preventDefault();
    if (!newLang.code.trim() || !newLang.name.trim()) return;
    try {
      await api.admin.upsertLanguage({
        code: newLang.code.trim().toLowerCase(),
        name: newLang.name.trim(),
        is_enabled: true,
        stt_supported: false,
      });
      setNewLang({ code: '', name: '' });
      toast('Đã thêm/cập nhật ngôn ngữ.');
      loadSettings();
    } catch (err) {
      toast(err?.message || 'Thêm ngôn ngữ thất bại.');
    }
  };

  const handleSaveAgent = async (e) => {
    e.preventDefault();
    try {
      await api.admin.updateAgentSettings({
        llm_model: agentForm.llm_model.trim(),
        context_size: Number(agentForm.context_size),
        ambiguity_threshold: Number(agentForm.ambiguity_threshold),
        token_budget: Number(agentForm.token_budget),
      });
      toast('Đã lưu cấu hình AI Agent.');
    } catch (err) {
      toast(err?.message || 'Giá trị cấu hình không hợp lệ.');
    }
  };

  return (
    <main className="flex-1 flex flex-col h-full overflow-hidden bg-slate-50 min-w-0">
      <header className="px-6 py-4 bg-white border-b border-slate-200 flex items-center justify-between flex-wrap gap-3 shrink-0">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Admin Portal</h2>
          <p className="text-xs text-slate-500">Quản trị thống kê, duyệt phản hồi, tài khoản & cấu hình AI Agent</p>
        </div>
        <div className="flex gap-1.5 bg-slate-100 p-1 rounded-lg text-xs font-semibold">
          {[
            ['metrics', 'Thống kê'],
            ['feedbacks', 'Duyệt Feedback'],
            ['users', 'Tài khoản'],
            ['settings', 'Ngôn ngữ & AI'],
          ].map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-md transition ${
                tab === k ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {loading && <div className="text-xs text-slate-400">Đang tải dữ liệu...</div>}

        {/* TAB 1: METRICS */}
        {tab === 'metrics' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Chất lượng dịch & Chi phí</h3>
              <div className="flex gap-1 bg-white border border-slate-200 rounded-lg p-1 text-xs font-semibold">
                {[['7d', '7 ngày'], ['30d', '30 ngày'], ['all', 'Tất cả']].map(([r, label]) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={`px-3 py-1 rounded-md transition ${
                      range === r ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                ['Tổng tin nhắn', metrics?.total_messages ?? 0],
                ['Tỷ lệ Cache Hit', `${metrics?.cache_hit_rate ?? 0}%`],
                ['Độ trễ P95', `${metrics?.latency_p95_ms ?? 0} ms`],
                ['Đánh giá trung bình', metrics?.avg_rating != null ? `${metrics.avg_rating} / 5` : 'N/A'],
                ['Điểm BLEU mới nhất', metrics?.latest_bleu != null ? metrics.latest_bleu : 'N/A'],
                ['Tổng chi phí AI', `$${Number(metrics?.total_cost_usd ?? 0).toFixed(4)}`],
              ].map(([label, val]) => (
                <div key={label} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
                  <div className="text-xs text-slate-500 mb-1">{label}</div>
                  <div className="text-2xl font-bold text-slate-900">{val}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB 2: FEEDBACK QUEUE */}
        {tab === 'feedbacks' && (
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Hàng đợi Phản hồi từ người dùng ({feedbacks.length})</h3>
            {feedbacks.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-400">
                Hiện chưa có phản hồi nào còn hạn.
              </div>
            ) : (
              <div className="space-y-3">
                {feedbacks.map((fb) => (
                  <div key={fb.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 shadow-sm">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-50 text-brand-700">
                        {fb.feedback_type}
                      </span>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          fb.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : fb.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {fb.status}
                      </span>
                    </div>
                    <div className="text-sm text-slate-800">{fb.comment}</div>
                    {fb.suggested_text && (
                      <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                        Đề xuất thay thế: <b>{fb.suggested_text}</b>
                      </div>
                    )}
                    {fb.status === 'PENDING' && (
                      <div className="flex items-center gap-2 pt-2 flex-wrap">
                        <select
                          value={fbDomains[fb.id] || 'AUTOMOTIVE'}
                          onChange={(e) => setFbDomains((p) => ({ ...p, [fb.id]: e.target.value }))}
                          className="text-xs border border-slate-300 rounded-lg px-2 py-1.5"
                        >
                          <option value="AUTOMOTIVE">AUTOMOTIVE</option>
                          <option value="REAL_ESTATE">REAL_ESTATE</option>
                          <option value="GENERAL">GENERAL</option>
                        </select>
                        <button
                          onClick={() => handleReviewFeedback(fb, 'APPROVED')}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                        >
                          Chấp thuận & Tạo Glossary
                        </button>
                        <button
                          onClick={() => handleReviewFeedback(fb, 'REJECTED')}
                          className="px-3 py-1.5 text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg"
                        >
                          Từ chối
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: USERS */}
        {tab === 'users' && (
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Danh sách Tài khoản ({users.length})</h3>
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">Người dùng</th>
                    <th className="p-3">Vai trò</th>
                    <th className="p-3">Trạng thái</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b border-slate-100 last:border-0">
                      <td className="p-3">
                        <div className="font-bold text-slate-800">{u.display_name}</div>
                        <div className="text-slate-500">{u.email}</div>
                      </td>
                      <td className="p-3 font-mono font-semibold">{u.role}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            u.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-2">
                        <button
                          onClick={() => handleUpdateUser(u, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' })}
                          className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 font-semibold"
                        >
                          Đổi thành {u.role === 'ADMIN' ? 'USER' : 'ADMIN'}
                        </button>
                        <button
                          onClick={() =>
                            handleUpdateUser(u, { status: u.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE' })
                          }
                          className={`px-2.5 py-1 rounded font-semibold ${
                            u.status === 'ACTIVE'
                              ? 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          }`}
                        >
                          {u.status === 'ACTIVE' ? 'Khóa' : 'Mở khóa'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 4: LANGUAGES & AGENT SETTINGS */}
        {tab === 'settings' && (
          <div className="grid lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800">Ngôn ngữ hỗ trợ (en bắt buộc bật)</h3>
              <div className="space-y-2">
                {languages.map((lang) => (
                  <div
                    key={lang.code}
                    className="flex items-center justify-between p-2.5 border border-slate-100 rounded-lg"
                  >
                    <div>
                      <span className="font-mono text-xs font-bold uppercase mr-2 text-brand-700">{lang.code}</span>
                      <span className="text-sm text-slate-800">{lang.name}</span>
                    </div>
                    <button
                      onClick={() => handleToggleLanguage(lang)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                        lang.is_enabled
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      {lang.is_enabled ? 'Đang bật' : 'Đang tắt'}
                    </button>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddLanguage} className="flex gap-2 pt-2 border-t border-slate-100">
                <input
                  value={newLang.code}
                  onChange={(e) => setNewLang((p) => ({ ...p, code: e.target.value }))}
                  placeholder="Mã (vd: ko)"
                  className="w-24 text-xs border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
                <input
                  value={newLang.name}
                  onChange={(e) => setNewLang((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Tên ngôn ngữ"
                  className="flex-1 text-xs border border-slate-300 rounded-lg px-2.5 py-1.5"
                />
                <button type="submit" className="px-3 py-1.5 bg-brand-600 text-white text-xs font-semibold rounded-lg">
                  + Thêm
                </button>
              </form>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800">4 Tham số AI Agent</h3>
              <form onSubmit={handleSaveAgent} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mô hình dịch chính (llm_model)</label>
                  <input
                    value={agentForm.llm_model}
                    onChange={(e) => setAgentForm((p) => ({ ...p, llm_model: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Số tin ngữ cảnh (context_size: 1..15)</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={agentForm.context_size}
                    onChange={(e) => setAgentForm((p) => ({ ...p, context_size: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Ngưỡng tối nghĩa (ambiguity_threshold: 0.0..1.0)
                  </label>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={1}
                    value={agentForm.ambiguity_threshold}
                    onChange={(e) => setAgentForm((p) => ({ ...p, ambiguity_threshold: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ngân sách demo (token_budget USD &gt; 0)</label>
                  <input
                    type="number"
                    step="1"
                    min={0.01}
                    value={agentForm.token_budget}
                    onChange={(e) => setAgentForm((p) => ({ ...p, token_budget: e.target.value }))}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-lg text-sm"
                >
                  Lưu cấu hình AI Agent
                </button>
              </form>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
