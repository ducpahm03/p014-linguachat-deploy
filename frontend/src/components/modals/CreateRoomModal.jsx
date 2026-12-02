import { useState, useEffect, useContext } from 'react';
import { AppCtx } from '../../contexts/AppContext';
import Modal from '../ui/Modal';
import { api } from '../../services/api';
import { getUiStrings } from '../../lib/i18n';

export function CreateRoomModal({ onCreate, onClose }) {
  const ctx = useContext(AppCtx);
  const ui = getUiStrings(ctx?.me?.lang);
  const [type, setType] = useState('GROUP');
  const [title, setTitle] = useState('');
  const [directory, setDirectory] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [query, setQuery] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .getUsers()
      .then((list) => setDirectory(Array.isArray(list) ? list : []))
      .catch(() => setDirectory([]));
  }, []);

  const filteredDirectory = directory.filter((u) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.display_name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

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
    const member_ids = Array.from(new Set(selectedIds));

    if (type === 'DIRECT' && member_ids.length !== 1) {
      return setErr('Phòng 1-1 cần chọn đúng 1 người nhận.');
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
    <Modal title={ui.createRoomTitle} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="flex gap-2 text-xs font-semibold">
          {[
            ['GROUP', ui.roomTypeGroup],
            ['DIRECT', ui.roomTypeDirect],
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
                  ? 'bg-blue-50 border-blue-500 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {type === 'GROUP' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{ui.groupNameLabel}</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={ui.groupNamePlaceholder}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              autoFocus
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold text-slate-700">
              {type === 'DIRECT' ? ui.selectRecipient : ui.addGroupMembers}
            </label>
            {selectedIds.length > 0 && (
              <span className="text-[11px] font-semibold text-blue-600">
                {ui.selectedCount(selectedIds.length)}
              </span>
            )}
          </div>

          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui.searchUserPlaceholder}
            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
          />

          <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
            {filteredDirectory.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400">
                {query.trim() ? ui.noMatchingUsers : ui.noOtherUsers}
              </div>
            ) : (
              filteredDirectory.map((u) => {
                const picked = selectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUser(u.id)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition ${
                      picked ? 'bg-blue-50 text-blue-800 font-semibold' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{u.display_name}</div>
                      {u.email && <div className="text-[11px] text-slate-400 font-normal truncate">{u.email}</div>}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {u.preferred_lang} {picked ? '✓' : ''}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            {ui.cancel}
          </button>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg"
          >
            {loading ? ui.creating : ui.createBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ManageMembersModal({ room, currentUserId, onAddMember, onRemoveMember, onClose }) {
  const ctx = useContext(AppCtx);
  const ui = getUiStrings(ctx?.me?.lang);
  const [directory, setDirectory] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [loadingId, setLoadingId] = useState(null);

  const memberList = Array.isArray(room.memberList) ? room.memberList : [];
  const totalMembers = memberList.length || room.members || 0;
  const isOwner =
    memberList.some((m) => m.id === currentUserId && m.role === 'OWNER') ||
    room.created_by === currentUserId;
  const existingIds = new Set(memberList.map((m) => m.id));

  const addableUsers = directory.filter((u) => {
    if (existingIds.has(u.id)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.display_name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    api
      .getUsers()
      .then((list) => setDirectory(Array.isArray(list) ? list : []))
      .catch(() => setDirectory([]));
  }, []);

  const handleAction = async (action, targetUser) => {
    const targetId = typeof targetUser === 'string' ? targetUser : targetUser?.id;
    const targetName = typeof targetUser === 'object' ? targetUser?.display_name || targetUser?.name : '';
    if (!targetId) return;
    setErr('');
    setOk('');
    setLoadingId(targetId);
    try {
      if (action === 'add') {
        await onAddMember(room.id, targetId);
        setOk(targetName ? `Đã thêm ${targetName} vào nhóm.` : 'Đã thêm thành viên vào nhóm.');
      } else {
        await onRemoveMember(room.id, targetId);
        setOk(targetName ? `Đã xóa ${targetName} khỏi nhóm.` : 'Đã xóa thành viên khỏi nhóm.');
      }
    } catch (error) {
      setErr(error?.message || 'Thao tác thất bại (chỉ Trưởng nhóm mới có quyền).');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <Modal title={ui.membersModalTitle(room.name, totalMembers)} onClose={onClose}>
      <div className="space-y-4 p-5">
        {/* Danh sách chi tiết thành viên hiện có trong nhóm */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {ui.inGroupCount(totalMembers)}
            </h4>
            {isOwner && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                {ui.youAreOwner}
              </span>
            )}
          </div>
          {memberList.length === 0 ? (
            <div className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg p-3 text-center">
              {ui.noOtherUsers}
            </div>
          ) : (
            <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
              {memberList.map((m) => {
                const isMe = m.id === currentUserId;
                const isGroupOwner = m.role === 'OWNER';
                return (
                  <div key={m.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0 uppercase text-[11px]">
                        {(m.name || '?').slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">
                          {m.name} {isMe && <span className="text-slate-400 font-normal">{ui.youTag}</span>}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] uppercase px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                            {m.lang || 'VI'}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                              isGroupOwner ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {isGroupOwner ? ui.ownerBadge : ui.memberBadge}
                          </span>
                        </div>
                      </div>
                    </div>
                    {isOwner && !isMe && (
                      <button
                        type="button"
                        disabled={loadingId === m.id}
                        onClick={() => handleAction('remove', m)}
                        className="shrink-0 text-[11px] font-semibold text-red-600 hover:bg-red-50 border border-red-200 rounded-md px-2 py-1 disabled:opacity-50"
                        title={ui.removeBtn}
                      >
                        {loadingId === m.id ? '...' : ui.removeBtn}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Tìm và thêm thành viên mới theo tên hoặc email */}
        {isOwner && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {ui.addNewMemberTitle}
            </h4>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={ui.searchUserPlaceholder}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-blue-500"
            />
            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white">
              {addableUsers.length === 0 ? (
                <div className="p-3 text-center text-xs text-slate-400">
                  {searchQuery.trim() ? ui.noMatchingUsers : ui.allUsersInGroup}
                </div>
              ) : (
                addableUsers.map((u) => (
                  <div key={u.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">{u.display_name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {u.email || ''}{' '}
                        <span className="font-mono uppercase text-[10px] px-1 rounded bg-slate-100 text-slate-600">
                          {u.preferred_lang}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={loadingId === u.id}
                      onClick={() => handleAction('add', u)}
                      className="shrink-0 px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                    >
                      {loadingId === u.id ? '...' : ui.addBtn}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {err && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}
        {ok && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">{ok}</div>}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
          >
            {ui.closeBtn}
          </button>
        </div>
      </div>
    </Modal>
  );
}
