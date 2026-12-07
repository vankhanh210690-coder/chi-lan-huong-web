interface SubcategoryItem {
  code: string;
  label: string;
}

interface SubcategoryListProps {
  items: SubcategoryItem[];
}

/**
 * Danh mục con hiển thị dưới category card active (vd dưới "Giáo viên"
 * hiện "CK1 · Tiếng Anh B1", "CH · Tiếng Anh B2", ...).
 *
 * Dùng `<ul>` semantic. Mỗi item là text đơn, không điều hướng — là
 * metadata hiển thị, không phải link con. Nếu cần navigate, parent page
 * dùng CategoryCard riêng.
 *
 * Skin V3: nằm trong panel kem — vạch trái vàng mảnh, chữ tím nhạt.
 */
export function SubcategoryList({ items }: SubcategoryListProps) {
  if (items.length === 0) return null;
  return (
    <ul className="ml-4 flex flex-col gap-1.5 border-l-2 border-[color:var(--a-gold-line)] pl-4 text-[14px] text-[color:var(--a-text-on-cream-muted)]">
      {items.map((item) => (
        <li key={item.code}>{item.label}</li>
      ))}
    </ul>
  );
}
