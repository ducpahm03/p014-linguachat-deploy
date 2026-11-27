import { useState } from 'react';
import { Tag } from '../ui/Common';
import { DECISIONS } from '../../data/mockData';
import { api } from '../../services/api';

export default function RightSidebar({ glossary, setGlossary, role, toast, aiOn }) {
  const [tab, setTab] = useState('gloss');
  const [en, setEn] = useState('');
  const [vi, setVi] = useState('');
  const [domain, setDomain] = useState('AUTOMOTIVE');
  const [domainFilter, setDomainFilter] = useState('ALL');
  const [editingId, setEditingId] = useState(null);
  const [editDef, setEditDef] = useState('');
  const admin = role === 'admin';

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
      toast('Đã thêm thuật ngữ vào Glossary.');
    } catch (err) {
      toast(err?.message || 'Không thể thêm thuật ngữ (kiểm tra trùng lặp hoặc quyền Admin).');
    }
  };

  const saveGlossaryEdit = async (g) => {
    try {
      const updated = await api.glossary.update(g.id, { definition: editDef.trim() });
      setGlossary(glossary.map((item) => (item.id === g.id ? { ...item, definition: updated?.definition ?? editDef.trim() } : item)));
      setEditingId(null);
      toast('Đã cập nhật thuật ngữ.');
    } catch (err) {
      toast(err?.message || 'Cập nhật thuật ngữ thất bại.');
    }
  };

  const filteredGlossary = glossary.filter((g) => domainFilter === 'ALL' || g.domain === domainFilter);

  const tabs = [['gloss', 'Thuật ngữ'], ['state', 'Trạng thái'], ['stats', 'Chỉ số']];
  const stat = (l, v) => (
    <div className="bg-white border border-slate-200 rounded-xl p-3">
      <div className="text-lg font-bold text-slate-800">{v}</div>
      <div className="text-[11px] text-slate-500">{l}</div>
    </div>
  );

  return (
    <aside
      className="w-[300px] flex-col h-full flex-shrink-0 hidden lg:flex transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderLeft: '1px solid var(--border-main)' }}
    >
      <div
        className="h-16 flex items-center px-5 gap-2 font-bold text-sm shrink-0"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderBottom: '1px solid var(--border-main)', color: 'var(--text-primary)' }}
      >
        <i className="fa-solid fa-robot text-brand-600"></i> Trợ lý Dịch thuật
        <span className="ml-auto flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
          <span className={`w-2 h-2 rounded-full ${aiOn ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
          {aiOn ? 'GPT-4o' : 'AI tắt'}
        </span>
      </div>

      <div
        className="flex text-xs font-semibold shrink-0"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderBottom: '1px solid var(--border-main)' }}
      >
        {tabs.map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`flex-1 py-2.5 border-b-2 transition ${tab === k ? 'border-brand-600 text-brand-500' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
          >
            {l}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Glossary tab */}
        {tab === 'gloss' && (
          <>
            {admin ? (
              <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="text-xs font-semibold text-slate-600">Thêm thuật ngữ (Admin)</div>
                <select
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  className="w-full text-xs border border-slate-200 rounded-lg px-2 py-1.5"
                >
                  <option value="AUTOMOTIVE">Ô tô (AUTOMOTIVE)</option>
                  <option value="REAL_ESTATE">Bất động sản (REAL_ESTATE)</option>
                  <option value="GENERAL">Chung (GENERAL)</option>
                </select>
                <input value={en} onChange={e => setEn(e.target.value)} placeholder="Thuật ngữ gốc (EN)" className="w-full text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-500" />
                <input value={vi} onChange={e => setVi(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder="Bản dịch (VI)" className="w-full text-sm border border-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-500" />
                <button onClick={add} className="w-full bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold py-1.5 rounded-lg">Thêm vào từ điển</button>
              </div>
            ) : (
              <div className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-xl p-3">
                <i className="fa-solid fa-lock mr-1"></i>Chỉ Quản trị viên được sửa từ điển. Bạn có thể sửa bản dịch trong tin nhắn để gửi phản hồi.
              </div>
            )}

            <div className="flex gap-1 text-[10px] font-semibold">
              {['ALL', 'AUTOMOTIVE', 'REAL_ESTATE', 'GENERAL'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDomainFilter(d)}
                  className={`flex-1 py-1 rounded border transition ${
                    domainFilter === d ? 'bg-brand-50 border-brand-400 text-brand-700' : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  {d === 'ALL' ? 'Tất cả' : d === 'AUTOMOTIVE' ? 'Ô tô' : d === 'REAL_ESTATE' ? 'BĐS' : 'Chung'}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              {filteredGlossary.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-400">Chưa có thuật ngữ nào.</div>
              )}
              {filteredGlossary.map((g, i) => (
                <div key={g.id || g.en + i} className="p-3 border-b border-slate-100 last:border-0 space-y-1.5 group">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-800">{g.en}</div>
                      <div className="text-xs text-brand-600 mt-0.5">{g.vi}</div>
                      {g.definition && <div className="text-[11px] text-slate-400 mt-0.5">{g.definition}</div>}
                    </div>
                    {admin ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => { setEditingId(g.id); setEditDef(g.definition || ''); }}
                          className="text-slate-300 hover:text-brand-600 opacity-0 group-hover:opacity-100"
                          title="Sửa mô tả"
                        >
                          <i className="fa-solid fa-pen text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            api.glossary.remove(g)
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
                      <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded font-mono border border-slate-200">{g.domain || 'EN-VI'}</span>
                    )}
                  </div>
                  {admin && editingId === g.id && (
                    <div className="flex gap-1 pt-1">
                      <input
                        value={editDef}
                        onChange={(e) => setEditDef(e.target.value)}
                        placeholder="Mô tả thuật ngữ..."
                        className="flex-1 text-xs border border-slate-300 rounded px-2 py-1"
                      />
                      <button type="button" onClick={() => saveGlossaryEdit(g)} className="px-2 py-1 bg-brand-600 text-white text-xs rounded">
                        Lưu
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="px-2 py-1 text-slate-500 text-xs rounded hover:bg-slate-100">
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* State tracking tab */}
        {tab === 'state' && (
          <>
            <p className="text-xs text-slate-500">AI theo dõi quyết định theo thời gian: tin sau có thể thay thế tin trước.</p>
            <ol className="relative border-l-2 border-slate-200 ml-2 space-y-4">
              {DECISIONS.map(d => (
                <li key={d.id} className="ml-4 relative">
                  <span className={`absolute -left-[23px] top-1 w-3 h-3 rounded-full border-2 border-white ${d.status === 'active' ? 'bg-emerald-500' : d.status === 'pending' ? 'bg-amber-400' : 'bg-slate-300'}`}></span>
                  <div className={`bg-white border rounded-xl p-2.5 ${d.status === 'superseded' ? 'border-slate-200 opacity-60' : 'border-slate-200'}`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <Tag id={d.thread} />
                      <span className="text-[10px] text-slate-400">{d.time} · {d.by}</span>
                    </div>
                    <p className={`text-sm font-medium ${d.status === 'superseded' ? 'line-through text-slate-500' : 'text-slate-800'}`}>{d.text}</p>
                    {d.note && <p className="text-[11px] mt-1 text-amber-700"><i className="fa-solid fa-arrow-turn-down mr-1"></i>{d.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}

        {/* Stats tab */}
        {tab === 'stats' && (
          admin ? (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-3">
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="font-semibold text-slate-700">Token hôm nay</span>
                  <span className="text-amber-600 font-semibold">82%</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-amber-500 rounded-full" style={{ width: '82%' }}></div>
                </div>
                <p className="text-[11px] text-amber-700 mt-2">
                  <i className="fa-solid fa-triangle-exclamation mr-1"></i>Sắp chạm hạn mức 100k token/ngày
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {stat('Chi phí hôm nay', '$0.42')}
                {stat('BLEU trung bình', '41.3')}
                {stat('Đánh giá người dùng', '4.6 / 5')}
                {stat('Độ trễ TB', '320ms')}
                {stat('Cache hit', '85%')}
                {stat('Bản dịch được sửa', '12')}
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-600">
                <b className="text-slate-800">Fallback:</b> NLLB / Google Translate — 2 lần được dùng khi GPT-4o lỗi.
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-xl p-3">
              <i className="fa-solid fa-lock mr-1"></i>Chỉ Quản trị viên xem được chỉ số chi phí và chất lượng.
            </div>
          )
        )}
      </div>
    </aside>
  );
}
