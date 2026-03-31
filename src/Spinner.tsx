export function Spinner({ size = "medium" }: { size?: "small" | "medium" | "large" }) {
  const sizeMap = {
    small: 16,
    medium: 24,
    large: 40
  };

  const dimension = sizeMap[size];

  return (
    <div
      className="spinner"
      style={{
        width: dimension,
        height: dimension,
        border: `${dimension / 8}px solid #e4e8ec`,
        borderTop: `${dimension / 8}px solid #2f6db2`,
        borderRadius: "50%",
        animation: "spin 0.8s linear infinite"
      }}
    />
  );
}
