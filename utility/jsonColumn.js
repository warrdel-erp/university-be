/**
 * Parses a JSON column value that may come back as a JSON string
 * (e.g., MariaDB LONGTEXT alias or double-serialized JSON).
 */
export function parseJsonColumnValue(rawValue) {
  let value = rawValue;
  let depth = 0;

  while (typeof value === "string" && depth < 3) {
    const trimmed = value.trim();
    if (!trimmed) {
      return value;
    }
    // Only unwrap nested JSON objects/arrays after the initial DB string parse.
    if (depth > 0 && !trimmed.startsWith("{") && !trimmed.startsWith("[")) {
      break;
    }
    try {
      value = JSON.parse(trimmed);
      depth += 1;
    } catch {
      return value;
    }
  }

  return value;
}

/**
 * Returns Sequelize attribute `get` and `set` accessors that normalize
 * stringified or double-encoded JSON values on read and write.
 */
export function jsonColumnAccessors(attributeName) {
  return {
    get() {
      return parseJsonColumnValue(this.getDataValue(attributeName));
    },
    set(value) {
      this.setDataValue(
        attributeName,
        typeof value === "string" ? parseJsonColumnValue(value) : value,
      );
    },
  };
}
