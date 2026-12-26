import { Customer, Order, Product, OrderStatus, NotificationLog, LogStatus, SystemLog } from '../../types';
import { safeJsonArray, normalizeDate, safeNumber } from '../../utils';

export type RawRecord = Record<string, unknown>;

export interface MapOrdersOptions {
  /** Preserve `DELETED` status as-is so delta sync can remove deleted orders from local cache. */
  preserveDeleted?: boolean;
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === 'object' && value !== null;
}

function pickValue(record: RawRecord, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (key in record && record[key] !== undefined && record[key] !== null) {
      return record[key];
    }
  }
  return undefined;
}

function pickString(record: RawRecord, keys: readonly string[], fallback = ''): string {
  for (const key of keys) {
    const val = record[key];
    if (val !== undefined && val !== null) {
      const str = String(val).trim();
      if (str !== '') return str;
    }
  }
  return fallback;
}

function pickCleanLine(record: RawRecord, keys: readonly string[], fallback = ''): string {
  return pickString(record, keys, fallback).replace(/[\r\n]/g, '');
}

function pickBoolean(record: RawRecord, keys: readonly string[]): boolean {
  for (const key of keys) {
    const val = record[key];
    if (val === true) return true;
    if (typeof val === 'string' && val.trim().toLowerCase() === 'true') return true;
  }
  return false;
}

function pickOptionalNumber(record: RawRecord, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const val = record[key];
    if (val === undefined || val === null) continue;
    const str = String(val).trim();
    if (str === '') continue;
    const parsed = Number(str);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function normalizeRawDateInput(rawDate: unknown): string {
  if (typeof rawDate === 'string') {
    const cleaned = rawDate
      .replace(/\//g, '-')
      .replace(/-0?/g, '-')
      .replace(/-(\d)(?!\d)/g, '-0$1');
    return normalizeDate(cleaned);
  }
  return normalizeDate(rawDate as string | Date | undefined);
}

function normalizeOrderStatus(rawStatus: unknown, preserveDeleted: boolean): OrderStatus {
  const statusRaw = String(rawStatus ?? '').trim().toUpperCase();
  if (statusRaw === 'DELETED') {
    return preserveDeleted ? ('DELETED' as unknown as OrderStatus) : OrderStatus.CANCELLED;
  }
  if (statusRaw === 'SHIPPED' || statusRaw === '已出貨') return OrderStatus.SHIPPED;
  if (statusRaw === 'PAID' || statusRaw === '已收款') return OrderStatus.PAID;
  if (statusRaw === 'PAID_UNSHIPPED' || statusRaw === '已收款未出貨') return OrderStatus.PAID_UNSHIPPED;
  if (statusRaw === 'CANCELLED' || statusRaw === '已取消' || statusRaw === '取消') return OrderStatus.CANCELLED;
  return OrderStatus.PENDING;
}

export class DataMapper {
  private static extractArray(input: unknown): unknown[] {
    if (Array.isArray(input)) return input;
    if (isRecord(input)) {
      if (Array.isArray(input.logs)) return input.logs;
      if (Array.isArray(input.data)) return input.data;
      if (Array.isArray(input.items)) return input.items;
      if (Array.isArray(input.result)) return input.result;
    }
    return [];
  }

  private static parseTaipeiTimestamp(rawTimestamp: unknown, rawTimestampStr: unknown): { ts: number; normalizedStr: string } {
    const formatTaipei = (ms: number): string => {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Taipei',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(new Date(ms));
        const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
        return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}:${get('second')}`;
      } catch {
        return '';
      }
    };

    if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp) && rawTimestamp > 0) {
      return {
        ts: rawTimestamp,
        normalizedStr: formatTaipei(rawTimestamp) || String(rawTimestampStr || ''),
      };
    }

    const str = String(rawTimestampStr || '').trim();
    if (!str) {
      return { ts: 0, normalizedStr: '' };
    }

    // Bare "YYYY-MM-DD HH:mm:ss" or "YYYY/MM/DD HH:mm:ss" without timezone -> interpret as Asia/Taipei (+08:00)
    const bareMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
    if (bareMatch) {
      const pad = (v?: string) => String(v || '0').padStart(2, '0');
      const iso = `${bareMatch[1]}-${pad(bareMatch[2])}-${pad(bareMatch[3])}T${pad(bareMatch[4])}:${pad(bareMatch[5])}:${pad(bareMatch[6])}+08:00`;
      const d = new Date(iso);
      if (!isNaN(d.getTime())) {
        const ms = d.getTime();
        return { ts: ms, normalizedStr: formatTaipei(ms) || str };
      }
    }

    // Standard JS Date string (e.g. Google Sheets Date.toString() "Mon Nov 16 2026 14:23:05 GMT+0800 (...)") or ISO string
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      const ms = parsed.getTime();
      return { ts: ms, normalizedStr: formatTaipei(ms) || str };
    }

    return { ts: 0, normalizedStr: str };
  }

  private static hashString(input: string): string {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  static mapSystemLogs(rawLogs: unknown): SystemLog[] {
    const list = this.extractArray(rawLogs);
    const seenCounts = new Map<string, number>();

    return list.map((log, idx) => {
      if (!isRecord(log)) {
        return {
          id: `invalid_${idx}`,
          timestampStr: '',
          timestamp: 0,
          actionType: 'UNKNOWN',
          target: '',
          details: String(log || ''),
        };
      }
      const { ts, normalizedStr } = this.parseTaipeiTimestamp(log.timestamp, log.timestampStr);
      const actionType = pickString(log, ['actionType'], 'UNKNOWN');
      const target = pickString(log, ['target']);
      const details = isRecord(log.details) || Array.isArray(log.details)
        ? JSON.stringify(log.details)
        : String(log.details || '');

      const sigBase = `${ts || normalizedStr || 'na'}_${actionType}_${this.hashString(`${target}|${details}`)}`;
      const count = (seenCounts.get(sigBase) || 0) + 1;
      seenCounts.set(sigBase, count);

      return {
        id: count === 1 ? sigBase : `${sigBase}_${count}`,
        timestampStr: normalizedStr,
        timestamp: ts,
        actionType,
        target,
        details,
      };
    });
  }

  static mapNotificationLogs(rawLogs: unknown): NotificationLog[] {
    const list = this.extractArray(rawLogs);
    return list.map((log, idx) => {
      if (!isRecord(log)) {
        return {
          id: `invalid_${idx}`,
          timestamp: Date.now(),
          triggerSource: 'UNKNOWN',
          ruleId: '',
          ruleName: '',
          status: 'ERROR' as LogStatus,
          details: {},
        };
      }
      let parsedDetails: Record<string, unknown> = {};
      try {
        if (typeof log.details === 'string') {
          parsedDetails = JSON.parse(log.details);
        } else if (isRecord(log.details)) {
          parsedDetails = log.details;
        }
      } catch {
        console.warn('Failed to parse log details:', log.details);
      }

      let ts = Date.now();
      if (log.timestamp) {
        const d = new Date(String(log.timestamp).replace(/-/g, '/'));
        if (!isNaN(d.getTime())) ts = d.getTime();
      }

      return {
        id: `${ts}_${pickString(log, ['ruleId'], 'norule')}_${idx}`,
        timestamp: ts,
        triggerSource: pickString(log, ['source'], 'UNKNOWN'),
        ruleId: pickString(log, ['ruleId']),
        ruleName: pickString(log, ['ruleName']),
        status: (pickString(log, ['status'], 'ERROR') as LogStatus),
        details: parsedDetails,
      };
    });
  }

  private static isValidRawCustomer(raw: unknown): raw is RawRecord {
    if (!isRecord(raw)) return false;

    const id = pickString(raw, ['ID', 'id']);
    const name = pickString(raw, ['客戶名稱', 'name']);

    if (id === '' || name === '') {
      if (typeof process !== 'undefined' && process.env.NODE_ENV !== 'production') {
        console.warn('⚠️ 發現並攔截 Google Sheets 的幽靈空列:', raw);
      }
      return false;
    }

    return true;
  }

  static mapCustomers(rawCustomers: unknown): Customer[] {
    const list = this.extractArray(rawCustomers);
    return list
      .filter((item): item is RawRecord => this.isValidRawCustomer(item))
      .map(c => {
        const name = pickCleanLine(c, ['客戶名稱', 'name']);
        const priceListKey =
          Object.keys(c).find(k => k.includes('價目表') || k.includes('Price') || k.includes('priceList')) || '價目表JSON';

        return {
          id: pickString(c, ['ID', 'id']),
          name,
          phone: pickString(c, ['電話', 'phone']),
          address: pickString(c, ['地址', 'address']),
          coordinates: pickString(c, ['座標位置', 'coordinates', 'GoogleMap網址', 'googleMapUrl']),
          deliveryTime: pickString(c, ['配送時間', 'deliveryTime', 'DeliveryTime']),
          deliveryMethod: pickString(c, ['配送方式', 'deliveryMethod', 'DeliveryMethod']),
          defaultTrip: pickString(c, ['預設趟數', 'defaultTrip']),
          paymentTerm: pickString(c, ['付款週期', 'paymentTerm'], 'daily'),
          defaultItems: safeJsonArray(pickValue(c, ['預設品項JSON', '預設品項', 'defaultItems'])),
          priceList: safeJsonArray(c[priceListKey] ?? c.priceList).map((pl: unknown) => {
            const row = isRecord(pl) ? pl : {};
            return {
              productId: pickString(row, ['productId']),
              price: safeNumber(row.price, 0, `Customer ${name} priceList.price`),
              unit: pickString(row, ['unit'], '斤'),
            };
          }),
          offDays: safeJsonArray(pickValue(c, ['公休日週期JSON', '公休日週期', 'offDays'])),
          holidayDates: safeJsonArray(pickValue(c, ['特定公休日JSON', '特定公休日', 'holidayDates'])).map((d: unknown) =>
            normalizeDate(d as string | Date | undefined)
          ),
          skipDates: safeJsonArray(pickValue(c, ['暫停日期JSON', '暫停日期', '剩貨暫停日', 'skipDates', 'SkipDates']))
            .map((d: unknown) => normalizeDate(d as string | Date | undefined))
            .filter(Boolean),
          autoOrderEnabled: pickBoolean(c, ['autoOrderEnabled', '自動建單開關']),
          isWatchlist: pickBoolean(c, ['isWatchlist', '易漏盯哨']),
          isPaused: pickBoolean(c, ['isPaused', '暫停供貨']),
          isArchived: pickBoolean(c, ['isArchived', '封存']),
          lastUpdated: safeNumber(pickValue(c, ['lastUpdated', 'LastUpdated']), 0, `Customer ${name} lastUpdated`),
        };
      });
  }

  static mapProducts(rawProducts: unknown): Product[] {
    const list = this.extractArray(rawProducts);
    return list
      .filter(isRecord)
      .map(p => {
        const name = pickCleanLine(p, ['品項', 'name']);
        return {
          id: pickString(p, ['ID', 'id']),
          name,
          unit: pickString(p, ['單位', 'unit']),
          price: safeNumber(pickValue(p, ['單價', 'price']), 0, `Product ${name} price`),
          category: pickString(p, ['分類', 'category'], 'other'),
          lastUpdated: safeNumber(pickValue(p, ['lastUpdated', 'LastUpdated']), 0, `Product ${name} lastUpdated`),
        };
      });
  }

  static mapOrders(
    rawOrders: unknown,
    customers?: Customer[],
    products?: Product[],
    fallbackProducts?: Product[],
    options?: MapOrdersOptions
  ): Order[] {
    const list = this.extractArray(rawOrders);
    const preserveDeleted = options?.preserveDeleted === true;
    const customerByName = new Map<string, Customer>();
    if (customers) {
      for (const c of customers) customerByName.set(c.name, c);
    }

    const findProduct = (name: string, id: string): Product | undefined => {
      if (products) {
        const match = products.find(p => (name && p.name === name) || (id && p.id === id));
        if (match) return match;
      }
      if (fallbackProducts) {
        return fallbackProducts.find(p => (name && p.name === name) || (id && p.id === id));
      }
      return undefined;
    };

    const orderMap: Record<string, Order> = {};

    for (const raw of list) {
      if (!isRecord(raw)) continue;

      const customerName = pickCleanLine(raw, ['客戶名', 'customerName', 'CustomerName'], '未知客戶');
      const rawDeliveryDate = pickValue(raw, ['配送日期', 'deliveryDate', 'DeliveryDate']);
      const rawDeliveryTime = pickString(raw, ['配送時間', 'deliveryTime', 'DeliveryTime']);
      const rawId = pickString(raw, ['訂單ID', 'id', 'ID']);
      const oid =
        rawId ||
        `MIGRATED-${customerName}-${String(rawDeliveryDate ?? '')}-${rawDeliveryTime}`.trim();

      if (!orderMap[oid]) {
        const normalizedDate = normalizeRawDateInput(rawDeliveryDate);
        const matchedCust = customerByName.get(customerName);

        let deliveryTime = rawDeliveryTime;
        let trip = pickString(raw, ['趟次', 'trip', 'Trip']);
        let isTimeAutoFilled = pickBoolean(raw, ['isTimeAutoFilled', '自動補齊時間']);
        let isTripAutoFilled = pickBoolean(raw, ['isTripAutoFilled', '自動補齊趟數']);

        // 雙重防護：如果外部來源 (如 LINE) 無配送時間或趟數，自動從店家預設帶入
        if (!deliveryTime && matchedCust?.deliveryTime && matchedCust.deliveryTime.trim() !== '') {
          deliveryTime = matchedCust.deliveryTime.trim();
          isTimeAutoFilled = true;
        }
        if (!trip && matchedCust?.defaultTrip && matchedCust.defaultTrip.trim() !== '') {
          trip = matchedCust.defaultTrip.trim();
          isTripAutoFilled = true;
        }

        orderMap[oid] = {
          id: oid,
          createdAt: String(pickValue(raw, ['建立時間', 'createdAt', 'CreatedAt']) ?? ''),
          customerName,
          deliveryDate: normalizedDate,
          deliveryTime,
          items: [],
          note: pickString(raw, ['備註', 'note', 'Note']),
          status: normalizeOrderStatus(pickValue(raw, ['狀態', 'status', 'Status']), preserveDeleted),
          source: pickString(raw, ['資料來源', 'source', 'Source']) || (oid.startsWith('AUTO-') ? '🤖 自動建單' : ''),
          deliveryMethod: pickString(raw, ['配送方式', 'deliveryMethod', 'DeliveryMethod']) || matchedCust?.deliveryMethod || '',
          trip,
          sortOrder: pickOptionalNumber(raw, ['SortOrder', 'sortOrder', '排序順序']),
          isTimeAutoFilled,
          isTripAutoFilled,
          assignedTo: pickString(raw, ['assigned_to', 'assignedTo', '指派人員ID']),
          assignedName: pickString(raw, ['assigned_name', 'assignedName', '指派人員姓名']),
          lastUpdated: safeNumber(pickValue(raw, ['lastUpdated', 'LastUpdated']), 0, `Order ${oid} lastUpdated`),
          // 雲端未提供版本號時必須留空：若自行填 1，後端會誤判為版本衝突
          version: pickOptionalNumber(raw, ['version', 'Version']),
          syncStatus: 'synced',
        };
      }

      const rawProdName = pickCleanLine(raw, ['品項', '品項名', 'productName', 'ProductName']);
      const rawProdId = pickCleanLine(raw, ['產品ID', 'productId', 'ProductId']);
      if (rawProdName || rawProdId) {
        const prod = findProduct(rawProdName, rawProdId);
        orderMap[oid].items.push({
          productId: prod ? prod.id : rawProdId || rawProdName,
          ...(rawProdName || prod?.name ? { productName: rawProdName || prod?.name } : {}),
          quantity: safeNumber(pickValue(raw, ['數量', 'quantity', 'Quantity']), 0, `Order ${oid} item ${rawProdName || rawProdId} quantity`),
          unit: pickString(raw, ['單位', 'unit', 'Unit']) || prod?.unit || '斤',
        });
      }
    }

    return Object.values(orderMap);
  }
}
