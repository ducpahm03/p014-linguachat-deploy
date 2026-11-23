import { useState } from 'react';
import Modal from '../ui/Modal';
import { Toggle } from '../ui/Common';

export default function SettingsModal({ settings, update, mode, setMode, aiOn, toggleAI, onClose }) {
  const Row = ({ t, d, children }) => (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-slate-100 last:border-0">
      <div>
        <div className="text-sm font-semibold text-slate-800">{t}</div>
        <div className="text-xs text-slate-500 mt-0.5">{d}</div>
      </div>
      {children}
    </div>
  );

  const themes = [
    { id: 'slate', name: 'Mặc định (Slate)', color: 'bg-slate-100 border-slate-300' },
    { id: 'blue', name: 'Xanh thanh lịch', color: 'bg-blue-100 border-blue-300' },
    { id: 'emerald', name: 'Xanh lá dịu mắt', color: 'bg-emerald-100 border-emerald-300' },
    { id: 'warm', name: 'Màu cát ấm', color: 'bg-amber-100 border-amber-300' },
    { id: 'dark', name: 'Tối cao cấp (Dark)', color: 'bg-slate-800 border-slate-700' },
  ];

  return (
    <Modal title="Cài đặt" onClose={onClose}>
      <div className="px-5 py-1">
        <Row t="Chủ đề màu nền" d="Chọn màu nền hiển thị cho khung chat.">
          <div className="flex gap-1.5 flex-wrap">
            {themes.map(th => (
              <button
                key={th.id}
                onClick={() => update({ theme: th.id })}
                title={th.name}
                className={`w-7 h-7 rounded-full border-2 transition ${th.color} ${
                  (settings.theme || 'slate') === th.id ? 'ring-2 ring-brand-500 ring-offset-2 scale-110' : 'opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </Row>
        <Row t="Ngôn ngữ nhận tin" d="Tin của người khác được dịch sang ngôn ngữ này.">
          <select
            value={settings.lang}
            onChange={e => update({ lang: e.target.value })}
            className="border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white"
          >
            <option value="VI">Tiếng Việt</option>
            <option value="EN">English</option>
            <option value="JA">日本語</option>
          </select>
        </Row>
        <Row t="Cách hiển thị tin nhắn" d="Gốc, song ngữ hoặc chỉ bản dịch.">
          <div className="flex bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold">
            {[['orig', 'Gốc'], ['both', 'Song ngữ'], ['trans', 'Dịch']].map(([k, l]) => (
              <button
                key={k}
                onClick={() => setMode(k)}
                className={`px-2 py-1 rounded-md ${mode === k ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </Row>
        <Row t="AI dịch tự động" d="Tắt thì tin gửi đi giữ nguyên bản.">
          <Toggle on={aiOn} onChange={toggleAI} />
        </Row>
        <Row t="Thông báo trên màn hình" d="Hiện thông báo khi có tin mới.">
          <Toggle on={settings.notify} onChange={v => update({ notify: v })} />
        </Row>
        <Row t="Âm thanh thông báo" d="Phát âm khi có tin mới.">
          <Toggle on={settings.sound} onChange={v => update({ sound: v })} />
        </Row>
        <Row t="Không lưu nội dung dịch lâu dài" d="Chỉ giữ trong phiên, phù hợp tin nhắn nhạy cảm.">
          <Toggle on={settings.privacy} onChange={v => update({ privacy: v })} />
        </Row>
      </div>
      <div className="px-5 py-3 bg-slate-50 rounded-b-2xl text-right">
        <button onClick={onClose} className="bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold px-4 py-2 rounded-lg">
          Xong
        </button>
      </div>
    </Modal>
  );
}
