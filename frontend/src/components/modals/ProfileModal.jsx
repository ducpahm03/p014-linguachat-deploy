import { useState } from 'react';
import Modal from '../ui/Modal';
import { Avatar } from '../ui/Common';
import { U, PROFILES } from '../../data/mockData';

export default function ProfileModal({ id, me, role, onSave, onClose, onDm }) {
  const self = id === 'me';
  const [d, setD] = useState({
    name: me.name || '', title: me.title || '', dept: me.dept || '',
    phone: me.phone || '', bio: me.bio || '', avatar: me.avatar || null,
  });
  const [err, setErr] = useState('');
  const set = (k, v) => { setD(x => ({ ...x, [k]: v })); setErr(''); };

  const pickImg = e => {
    const f = e.target.files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 160;
      const sq = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - sq) / 2, (img.height - sq) / 2, sq, sq, 0, 0, 160, 160);
      set('avatar', c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => setErr('Không đọc được ảnh này. Chọn tệp JPG hoặc PNG.');
    img.src = URL.createObjectURL(f);
  };

  const save = () => d.name.trim() ? onSave({ ...d, name: d.name.trim() }) : setErr('Tên hiển thị không được để trống.');
  const inp = 'w-full text-sm border border-slate-300 rounded-lg px-2.5 py-2 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500';
  const field = (l, k, ph, max = 60) => (
    <label key={k} className="block mb-3">
      <span className="text-xs font-semibold text-slate-600">{l}</span>
      <input value={d[k]} maxLength={max} onChange={e => set(k, e.target.value)} placeholder={ph} className={inp + ' mt-1'} />
    </label>
  );

  if (!self) {
    const u = U[id];
    const pr = PROFILES[id] || {};
    const Info = ({ i, v }) => v ? (
      <div className="flex items-center gap-3 text-sm text-slate-700">
        <i className={`fa-solid ${i} w-4 text-slate-400`}></i>{v}
      </div>
    ) : null;
    return (
      <Modal title="Hồ sơ" onClose={onClose}>
        <div className="p-6 flex flex-col items-center text-center">
          <Avatar src={u.avatar} name={u.name} size={88} />
          <h4 className="text-lg font-bold text-slate-900 mt-3">{u.name}</h4>
          <p className="text-sm text-slate-500">{pr.title}</p>
          <span className="mt-2 text-[11px] font-semibold bg-brand-50 text-brand-700 border border-brand-200 px-2 py-0.5 rounded-full">
            Viết bằng {{ JA: 'tiếng Nhật', DE: 'tiếng Đức', EN: 'tiếng Anh' }[u.lang]}, AI dịch sang tiếng Việt cho bạn
          </span>
          <div className="w-full mt-5 space-y-2.5 text-left">
            <Info i="fa-building" v={pr.dept} />
            <Info i="fa-envelope" v={pr.email} />
          </div>
          {onDm && (
            <button onClick={() => onDm(id)} className="mt-5 w-full bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold py-2 rounded-lg">
              <i className="fa-regular fa-comment mr-1.5"></i>Nhắn tin
            </button>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Hồ sơ của bạn" onClose={onClose}>
      <div className="p-5">
        <div className="flex items-center gap-4 mb-5">
          <Avatar src={d.avatar} name={d.name} size={72} />
          <div className="text-sm">
            <label htmlFor="avatar-up" className="cursor-pointer font-semibold text-brand-600 hover:underline">Đổi ảnh đại diện</label>
            <input id="avatar-up" type="file" accept="image/*" className="hidden" onChange={pickImg} />
            {d.avatar && <button onClick={() => set('avatar', null)} className="block text-xs text-slate-500 hover:text-red-500 mt-1">Xóa ảnh</button>}
            <div className="text-xs text-slate-400 mt-1">{me.email} · {role === 'admin' ? 'Quản trị viên' : 'Thành viên'}</div>
          </div>
        </div>
        {field('Tên hiển thị *', 'name', 'Nguyễn Minh', 40)}
        {field('Chức danh', 'title', 'Chuyên viên Logistics')}
        {field('Phòng ban', 'dept', 'Vận hành cảng')}
        {field('Số điện thoại', 'phone', '+84 ...', 20)}
        <label className="block">
          <span className="text-xs font-semibold text-slate-600">Giới thiệu</span>
          <textarea value={d.bio} maxLength={120} rows={2} onChange={e => set('bio', e.target.value)} placeholder="Một dòng về bạn" className={inp + ' mt-1'} />
          <span className="text-[10px] text-slate-400 float-right">{d.bio.length}/120</span>
        </label>
        {err && <div role="alert" className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">{err}</div>}
      </div>
      <div className="px-5 py-3 bg-slate-50 rounded-b-2xl flex justify-end gap-2">
        <button onClick={onClose} className="text-sm text-slate-600 px-3 py-2 rounded-lg hover:bg-white">Hủy</button>
        <button onClick={save} className="bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold px-4 py-2 rounded-lg">Lưu thay đổi</button>
      </div>
    </Modal>
  );
}
