import { useState, useEffect } from 'react';
import Modal from '../ui/Modal';
import { api } from '../../services/api';

export function CreateRoomModal({ onCreate, onClose }) {
  const [type, setType] = useState('GROUP');
  const [title, setTitle] = useState('');
  const [directory, setDirectory] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [memberIdsText, setMemberIdsText] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .getUsers()
      .then((list) => setDirectory(Array.isArray(list) ? list : []))
      .catch(() => setDirectory([]));
  }, []);

  const toggleUser = (id) => {
    if (type === 'DIRECT') {
      setSelectedIds([id]);
    } else {
      setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    }
    setErr('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const manualIds = memberIdsText
      .split(/[,\n\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const member_ids = Array.from(new Set([...selectedIds, ...manualIds]));

    if (type === 'DIRECT' && member_ids.length !== 1) {
      return setErr('Phòng 1-1 (DIRECT) cần chọn đúng 1 người nhận.');
    }
    if (type === 'GROUP' && !title.trim()) {
      return setErr('Vui lòng nhập tên nhóm.');
    }

    setErr('');
    setLoading(true);
    try {
      await onCreate({
        type,
        title: type === 'GROUP' ? title.trim() : undefined,
        member_ids,
      });
      onClose();
    } catch (error) {
      setErr(error?.message || 'Không tạo được phòng chat.');
      setLoading(false);
    }
  };

  return (
    <Modal title="Tạo phòng chat mới" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="flex gap-2 text-xs font-semibold">
          {[
            ['GROUP', 'Phòng Nhóm (GROUP)'],
            ['DIRECT', 'Chat 1-1 (DIRECT)'],
          ].map(([k, label]) => (
            <button
              type="button"
              key={k}
              onClick={() => {
                setType(k);
                if (k === 'DIRECT' && selectedIds.length > 1) {
                  setSelectedIds(selectedIds.slice(0, 1));
                }
                setErr('');
              }}
              className={`flex-1 py-2 rounded-lg border transition ${
                type === k
                  ? 'bg-brand-50 border-brand-500 text-brand-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {type === 'GROUP' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tên nhóm</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Dự án VF8 Việt - Mỹ"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-500"
              autoFocus
            />
          </div>
        )}

        {directory.length > 0 && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {type === 'DIRECT' ? 'Chọn người nhận' : 'Chọn thành viên thêm vào nhóm'}
            </label>
            <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {directory.map((u) => {
                const picked = selectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUser(u.id)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition ${
                      picked ? 'bg-brand-50 text-brand-800 font-semibold' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>{u.display_name}</span>
                    <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {u.preferred_lang} {picked ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {type === 'DIRECT'
              ? 'Hoặc nhập UUID người nhận'
              : 'Hoặc nhập thêm UUID thành viên (tùy chọn, cách nhau bằng dấu phẩy)'}
          </label>
          <textarea
            rows={2}
            value={memberIdsText}
            onChange={(e) => setMemberIdsText(e.target.value)}
            placeholder="00000000-0000-4000-8000-..."
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-brand-500"
          />
        </div>

        {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 text-sm font-semibold bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white rounded-lg"
          >
            {loading ? 'Đang tạo...' : 'Tạo phòng'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ManageMembersModal({ room, onAddMember, onRemoveMember, onClose }) {
  const [directory, setDirectory] = useState([]);
  const [userId, setUserId] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .getUsers()
      .then((list) => setDirectory(Array.isArray(list) ? list : []))
      .catch(() => setDirectory([]));
  }, []);

  const handleAction = async (action) => {
    const trimmed = userId.trim();
    if (!trimmed) return setErr('Vui lòng chọn hoặc nhập UUID thành viên.');
    setErr('');
    setOk('');
    setLoading(true);
    try {
      if (action === 'add') {
        await onAddMember(room.id, trimmed);
        setOk('Đã thêm thành viên vào nhóm.');
      } else {
        await onRemoveMember(room.id, trimmed);
        setOk('Đã xóa thành viên khỏi nhóm.');
      }
      setUserId('');
    } catch (error) {
      setErr(error?.message || 'Thao tác thất bại (chỉ OWNER mới có quyền).');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Thành viên phòng: ${room.name}`} onClose={onClose}>
      <div className="space-y-4 p-5">
        <p className="text-xs text-slate-500">
          Chọn thành viên hoặc nhập UUID để thêm / xóa khỏi nhóm (yêu cầu quyền trưởng nhóm <b>OWNER</b>).
        </p>
        {directory.length > 0 && (
          <select
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white focus:outline-none focus:border-brand-500"
          >
            <option value="">-- Chọn thành viên --</option>
            {directory.map((u) => (
              <option key={u.id} value={u.id}>
                {u.display_name} ({u.preferred_lang})
              </option>
            ))}
          </select>
        )}
        <input
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          placeholder="Hoặc nhập UUID người dùng..."
          className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-brand-500"
          autoFocus
        />
        {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}
        {ok && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{ok}</div>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleAction('remove')}
            className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 rounded-lg"
          >
            Xóa thành viên
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleAction('add')}
            className="px-4 py-2 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded-lg"
          >
            + Thêm thành viên
          </button>
        </div>
      </div>
    </Modal>
  );
}
