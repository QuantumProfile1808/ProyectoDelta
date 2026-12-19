export default function ProductPhoto({ url }) {
  const photoUrl = url?.trim();
  // A missing or failed photo should leave no space in the product row.
  if (!/^https?:\/\//i.test(photoUrl ?? "")) return null;

  return (
    <img
      className="cashier-product-photo"
      key={photoUrl}
      src={photoUrl}
      alt=""
      width="52"
      height="52"
      loading="lazy"
      decoding="async"
      onError={(event) => { event.currentTarget.hidden = true; }}
    />
  );
}
