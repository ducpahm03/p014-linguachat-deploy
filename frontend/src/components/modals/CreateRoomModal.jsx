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

export function ManageMembersModal({ room, currentUserId, onAddMember, onRemoveMember, onClose }) {
  const [directory, setDirectory] = useState([]);
  const [userId, setUserId] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loading, setLoading] = useState(false);

  const memberList = Array.isArray(room.memberList) ? room.memberList : [];
  const totalMembers = memberList.length || room.members || 0;
  const isOwner = memberList.some((m) => m.id === currentUserId && m.role === 'OWNER') || room.created_by === currentUserId;
  const existingIds = new Set(memberList.map((m) => m.id));
  const addableUsers = directory.filter((u) => !existingIds.has(u.id));

  useEffect(() => {
    api
      .getUsers()
      .then((list) => setDirectory(Array.isArray(list) ? list : []))
      .catch(() => setDirectory([]));
  }, []);

  const handleAction = async (action, overrideId) => {
    const trimmed = (overrideId ?? userId).trim();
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
      if (!overrideId) setUserId('');
    } catch (error) {
      setErr(error?.message || 'Thao tác thất bại (chỉ OWNER mới có quyền).');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={`Thành viên nhóm: ${room.name} (${totalMembers})`} onClose={onClose}>
      <div className="space-y-4 p-5">
        {/* Danh sách chi tiết thành viên hiện có trong nhóm */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Danh sách thành viên ({totalMembers})
            </h4>
            {isOwner && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                Bạn là Trưởng nhóm
              </span>
            )}
          </div>
          {memberList.length === 0 ? (
            <div className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
              Chưa có thông tin chi tiết thành viên.
            </div>
          ) : (
            <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
              {memberList.map((m) => {
                const isMe = m.id === currentUserId;
                const isGroupOwner = m.role === 'OWNER';
                return (
                  <div key={m.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-brand-100 text-brand-700 font-bold flex items-center justify-center shrink-0 uppercase text-[11px]">
                        {(m.name || '?').slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">
                          {m.name} {isMe && <span className="text-slate-400 font-normal">(Bạn)</span>}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] uppercase px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                            {m.lang || 'VI'}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                              isGroupOwner
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {isGroupOwner ? 'Trưởng nhóm' : 'Thành viên'}
                          </span>
                        </div>
                      </div>
                    </div>
                    {isOwner && !isMe && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleAction('remove', m.id)}
                        className="shrink-0 text-[11px] font-semibold text-red-600 hover:bg-red-50 border border-red-200 rounded-md px-2 py-1 disabled:opacity-50"
                        title="Xóa khỏi nhóm"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Khu vực thêm / xóa thành viên */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <p className="text-xs text-slate-500">
            Thêm thành viên mới vào nhóm (yêu cầu quyền trưởng nhóm <b>OWNER</b>):
          </p>
          {addableUsers.length > 0 && (
            <select
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white focus:outline-none focus:border-brand-500"
            >
              <option value="">-- Chọn người dùng để thêm --</option>
              {addableUsers.map((u) => (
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
          />
          {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}
          {ok && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{ok}</div>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleAction('add')}
              className="px-4 py-2 text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white rounded-lg disabled:opacity-50"
            >
              + Thêm thành viên
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
