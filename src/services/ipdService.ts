// Mock IPD Service สำหรับแดชบอร์ด demo
import { executeSqlViaApiQueued as executeSqlViaApi } from '@/services/bmsSession';

// 1. KPI Summary (admit, discharge, no doctor)
export const getIpdKpiSummary = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const metricQueries: Record<string, string> = {
      dch_count: `SELECT COUNT(an) AS value FROM ipt WHERE dchdate BETWEEN '${startDate}' AND '${endDate}'`,
      admit_count: `SELECT COUNT(an) AS value FROM ipt WHERE regdate BETWEEN '${startDate}' AND '${endDate}'`,
      current_admit_count: `SELECT COUNT(an) AS value FROM ipt WHERE dchdate IS NULL AND ipt.confirm_discharge = 'N'`,
      no_doctor_count: `SELECT COUNT(ipt.an) AS value FROM ipt LEFT OUTER JOIN ipt_doctor_list il1 ON il1.an = ipt.an AND il1.ipt_doctor_type_id = 1 AND il1.active_doctor = 'Y' WHERE ipt.dchdate IS NULL AND ipt.confirm_discharge = 'N' AND il1.doctor IS NULL AND ipt.regdate BETWEEN '${startDate}' AND '${endDate}'`,
      pttype_check_count: `SELECT COUNT(i.an) AS value FROM ipt i LEFT OUTER JOIN ipt_pttype_check ic ON ic.an = i.an WHERE i.dchdate IS NULL AND ic.pttype_check = 'Y' AND i.regdate BETWEEN '${startDate}' AND '${endDate}'`,
      waiting_surgery_count: `SELECT COUNT(an) AS value FROM ipt WHERE dchdate IS NULL AND operation_status_id = '1'`,
      total_real_beds: `SELECT SUM(w.bedcount) AS value FROM ward w WHERE w.ward_active = 'Y'`,
      real_occupied_beds: `SELECT COUNT(DISTINCT ia.bedno) AS value FROM iptadm ia JOIN ipt i ON i.an = ia.an WHERE i.regdate BETWEEN '${startDate}' AND '${endDate}'`,
    };

    const entries = Object.entries(metricQueries);
    const settled = await Promise.allSettled(entries.map(([, sql]) => executeSqlViaApi(sql, connectionConfig)));

    const values: Record<string, number> = {};
    const errors: Record<string, string> = {};

    settled.forEach((result, index) => {
      const [metricKey] = entries[index];

      if (result.status === 'rejected') {
        errors[metricKey] = result.reason instanceof Error ? result.reason.message : 'ไม่สามารถโหลดข้อมูลได้';
        values[metricKey] = 0;
        return;
      }

      const response = result.value as any;
      if (!response || response.MessageCode !== 200) {
        errors[metricKey] = response?.Message || 'ไม่สามารถโหลดข้อมูลได้';
        values[metricKey] = 0;
        return;
      }

      const firstRow = Array.isArray(response.data) ? response.data[0] : null;
      const rawValue = firstRow?.value ?? firstRow?.VALUE ?? 0;
      values[metricKey] = Number(rawValue ?? 0);
    });

    return {
      data: [
        {
          ...values,
          _errors: errors,
        },
      ],
    };
  } catch (e) {
    console.error('getIpdKpiSummary error:', e);
    return {
      data: [
        {
          admit_count: 0,
          dch_count: 0,
          current_admit_count: 0,
          no_doctor_count: 0,
          pttype_check_count: 0,
          waiting_surgery_count: 0,
          total_real_beds: 0,
          real_occupied_beds: 0,
          _errors: {
            global: e instanceof Error ? e.message : 'ไม่สามารถโหลดข้อมูล KPI ได้',
          },
        },
      ],
    };
  }
};

// 11. Census by Ward (Unique AN per ward in period including transfers)
export const getIpdCensusByWard = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT w.name AS label, COUNT(DISTINCT ward_data.an) AS count
      FROM (
        -- 1. ผู้ป่วยที่แอดมิทในตึกปัจจุบัน และคาบเกี่ยวกับช่วงวันที่เลือก
        SELECT an, ward FROM ipt 
        WHERE regdate <= '${endDate}' AND (dchdate >= '${startDate}' OR dchdate IS NULL)
        UNION
        -- 2. ประวัติการย้ายตึกเข้า (iptbedmove) ในช่วงวันที่เลือก
        SELECT an, nward AS ward FROM iptbedmove 
        WHERE movedate BETWEEN '${startDate}' AND '${endDate}'
      ) AS ward_data
      LEFT JOIN ward w ON w.ward = ward_data.ward
      GROUP BY ward_data.ward, w.name
      ORDER BY count DESC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdCensusByWard error:', e);
    return { data: [] };
  }
};

// 2. Breakdown (Donut Chart)
export const getIpdBreakdown = async (connectionConfig: any, type: string, startDate: string, endDate: string) => {
  try {
    let sql = '';
    if (type === 'ward') {
      sql = `
        SELECT w.name AS label, COUNT(i.an) AS count
        FROM ipt i
        LEFT JOIN ward w ON w.ward = i.ward
        WHERE i.dchdate IS NULL
          AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
        GROUP BY i.ward, w.name
        ORDER BY count DESC
      `;
    } else if (type === 'pttype') {
      sql = `
        SELECT p.name AS label, COUNT(i.an) AS count
        FROM ipt i
        LEFT JOIN pttype p ON p.pttype = i.pttype
        WHERE i.dchdate IS NULL
          AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
        GROUP BY i.pttype, p.name
        ORDER BY count DESC
      `;
    } else if (type === 'group') {
      sql = `
        SELECT g.name AS label, COUNT(i.an) AS count
        FROM ipt i
        LEFT JOIN ptgroup g ON g.ptgroup = i.ptgroup
        WHERE i.dchdate IS NULL
          AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
        GROUP BY i.ptgroup, g.name
        ORDER BY count DESC
      `;
    } else if (type === 'diagnosis_pdx') {
      sql = `
        SELECT i1.name AS label, COUNT(i.an) AS count
        FROM iptdiag i
        LEFT JOIN icd101 i1 ON i1.code = i.icd10
        LEFT JOIN ipt p ON p.an = i.an
        WHERE p.dchdate >= '${startDate}' AND p.dchdate <= '${endDate}'
          AND i.diagtype = '1'
        GROUP BY i.icd10, i1.name
        ORDER BY count DESC
        LIMIT 10
      `;
    } else if (type === 'diagnosis_all') {
      sql = `
        SELECT i1.name AS label, COUNT(i.an) AS count
        FROM iptdiag i
        LEFT JOIN icd101 i1 ON i1.code = i.icd10
        LEFT JOIN ipt p ON p.an = i.an
        WHERE p.dchdate >= '${startDate}' AND p.dchdate <= '${endDate}'
        GROUP BY i.icd10, i1.name
        ORDER BY count DESC
        LIMIT 10
      `;
    }
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdBreakdown error:', e);
    return { data: [] };
  }
};

/**
 * PDPA-compliant person name mask — แสดงชื่อ + นามสกุล ปิดท้ายด้วย xxxx
 * รูปแบบตาม AGENTS.md
 */
function maskPersonName(prefix: string, firstName: string, lastName: string): string {
  const p = prefix ? prefix.trim() + ' ' : ''
  const f = firstName ? firstName.trim() : ''
  const l = lastName ? lastName.trim() : ''
  const full = (p + f + (f && l ? ' ' : '') + l).trim()
  if (!full) return 'ไม่ระบุ'
  if (full.length <= 4) return 'xxxx'
  return full.slice(0, -4) + 'xxxx'
}

/**
 * Mask a full name string (from `name` column) when fname/lname are unavailable.
 */
function maskFullName(fullName: string): string {
  const trimmed = fullName.trim()
  if (!trimmed) return 'ไม่ระบุ'
  if (trimmed.length <= 4) return 'xxxx'
  return trimmed.slice(0, -4) + 'xxxx'
}

/**
 * Get field value from API response row, checking both given case and UPPERCASE.
 * MySQL drivers may return field names in uppercase.
 */
function getFieldValue(row: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null) {
      return String(row[key])
    }
    const upperKey = key.toUpperCase()
    if (row[upperKey] !== undefined && row[upperKey] !== null) {
      return String(row[upperKey])
    }
  }
  return ''
}

// 3. Rankings (Tables) — Two-Step Query Pattern to avoid PDPA masking
export const getIpdRankings = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    // Step 1: Get doctor codes and counts from ipt (no doctor JOIN)
    const step1Sql = `
      SELECT i.admdoctor AS doctor_code, COUNT(i.an) AS patient_count
      FROM ipt i
      WHERE i.dchdate IS NULL
        AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
        AND i.admdoctor IS NOT NULL AND i.admdoctor <> ''
      GROUP BY i.admdoctor
      ORDER BY patient_count DESC
      LIMIT 10
    `
    const step1Response = await executeSqlViaApi(step1Sql, connectionConfig)
    const step1Rows = Array.isArray(step1Response.data) ? step1Response.data : []

    if (step1Rows.length === 0) {
      return { data: [] }
    }

    // Step 2: Get doctor name parts from doctor table (no ipt = no PDPA masking)
    const codes = step1Rows.map((r: any) => String(r.doctor_code ?? '')).filter((c: string) => c !== '')
    const nameMap = new Map<string, string>()

    if (codes.length > 0) {
      const dbType = connectionConfig.databaseType || 'postgresql'
      const codeList = codes.map((c: string) => `'${c.replace(/'/g, "''")}'`).join(', ')
      const inner =
        `SELECT ` +
        `code as doctor_code, ` +
        `pname as prefix, ` +
        `fname as fn, ` +
        `lname as ln, ` +
        `name as physician ` +
        `FROM doctor ` +
        `WHERE code IN (${codeList})`
      const step2Sql = dbType === 'mysql'
        ? `SELECT doctor_code, prefix, fn, ln, physician FROM (${inner}) AS t`
        : inner
      const step2Response = await executeSqlViaApi(step2Sql, connectionConfig)
      const step2Rows = Array.isArray(step2Response.data) ? step2Response.data : []
      step2Rows.forEach((row: any) => {
        const doctorCode = getFieldValue(row, 'doctor_code')
        const prefix = getFieldValue(row, 'prefix')
        const fn = getFieldValue(row, 'fn', 'fname')
        const ln = getFieldValue(row, 'ln', 'lname')
        const physician = getFieldValue(row, 'physician', 'name')
        let displayName = maskPersonName(prefix, fn, ln)
        if (displayName === 'ไม่ระบุ' && physician) {
          displayName = maskFullName(physician)
        }
        nameMap.set(doctorCode, displayName)
      })
    }

    const merged = step1Rows.map((r: any) => ({
      doctor_code: String(r.doctor_code ?? ''),
      patient_count: Number(r.patient_count ?? 0),
      doctor_name: nameMap.get(String(r.doctor_code ?? '')) || 'ไม่ระบุ',
    }))

    return { data: merged }
  } catch (e) {
    console.error('getIpdRankings error:', e)
    return { data: [] }
  }
}

// 4. Ward Ranking Table
export const getIpdWardRanking = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT w.name AS ward_name, COUNT(i.an) AS patient_count
      FROM ipt i
      LEFT JOIN ward w ON w.ward = i.ward
      WHERE i.dchdate IS NULL
        AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
      GROUP BY i.ward, w.name
      ORDER BY patient_count DESC
      LIMIT 10
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdWardRanking error:', e);
    return { data: [] };
  }
};

// 5. Price Group Breakdown (สิทธิการรักษา)
export const getIpdPriceGroupBreakdown = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT pg.pttype_price_group_name AS label, COUNT(i.an) AS count
      FROM ipt i
      LEFT JOIN pttype pt ON pt.pttype = i.pttype
      LEFT JOIN pttype_price_group pg ON pg.pttype_price_group_id = pt.pttype_price_group_id
      WHERE i.dchdate IS NULL
        AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
      GROUP BY pt.pttype_price_group_id, pg.pttype_price_group_name
      ORDER BY count DESC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdPriceGroupBreakdown error:', e);
    return { data: [] };
  }
};

// 12. Chart Summary
export const getIpdChartSummary = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT
        COALESCE(SUM(CASE WHEN ipt_summary_status_id > 2 THEN 1 ELSE 0 END), 0) AS summarized_chart_count,
        COALESCE(SUM(CASE WHEN ipt_summary_status_id = 1 THEN 1 ELSE 0 END), 0) AS unsummarized_chart_count
      FROM ipt
      WHERE dchdate BETWEEN '${startDate}' AND '${endDate}'
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdChartSummary error:', e);
    return { data: [{ summarized_chart_count: 0, unsummarized_chart_count: 0 }] };
  }
};

// 6. Admit Type Breakdown
export const getIpdAdmitTypeBreakdown = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT ia.ipt_admit_type_name AS label, COUNT(i.an) AS count
      FROM ipt i
      LEFT JOIN ipt_admit_type ia ON ia.ipt_admit_type_id = i.ipt_admit_type_id
      WHERE i.regdate BETWEEN '${startDate}' AND '${endDate}'
      AND i.dchdate IS NULL
      GROUP BY i.ipt_admit_type_id, ia.ipt_admit_type_name
      ORDER BY count DESC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdAdmitTypeBreakdown error:', e);
    return { data: [] };
  }
};

// 7. Discharge Type Breakdown
export const getIpdDischargeTypeBreakdown = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT dt.name AS label, COUNT(i.an) AS count
      FROM ipt i
      LEFT JOIN dchtype dt ON dt.dchtype = i.dchtype
      WHERE i.dchdate IS NOT NULL
        AND i.dchdate BETWEEN '${startDate}' AND '${endDate}'
      GROUP BY i.dchtype, dt.name
      ORDER BY count DESC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdDischargeTypeBreakdown error:', e);
    return { data: [] };
  }
};

// 8. Discharge Status Breakdown
export const getIpdDischargeStatusBreakdown = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT ds.name AS label, COUNT(i.an) AS count
      FROM ipt i
      LEFT JOIN dchstts ds ON ds.dchstts = i.dchstts
      WHERE i.dchdate IS NOT NULL
        AND i.dchdate BETWEEN '${startDate}' AND '${endDate}'
      GROUP BY i.dchstts, ds.name
      ORDER BY count DESC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdDischargeStatusBreakdown error:', e);
    return { data: [] };
  }
};

// 9. Daily Admit vs Discharge Comparison
export const getIpdDailyAdmitDischargeComparison = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      WITH DateRange AS (
        SELECT DISTINCT CAST(regdate AS DATE) AS date FROM ipt 
        WHERE CAST(regdate AS DATE) BETWEEN '${startDate}' AND '${endDate}'
        UNION
        SELECT DISTINCT CAST(dchdate AS DATE) AS date FROM ipt 
        WHERE CAST(dchdate AS DATE) BETWEEN '${startDate}' AND '${endDate}'
      )
      SELECT 
        dr.date,
        COUNT(DISTINCT CASE WHEN CAST(i.regdate AS DATE) = dr.date THEN i.an END) AS admit,
        COUNT(DISTINCT CASE WHEN CAST(i.dchdate AS DATE) = dr.date THEN i.an END) AS discharge
      FROM DateRange dr
      LEFT JOIN ipt i ON (CAST(i.regdate AS DATE) = dr.date OR CAST(i.dchdate AS DATE) = dr.date)
      GROUP BY dr.date
      ORDER BY dr.date ASC
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdDailyAdmitDischargeComparison error:', e);
    return { data: [] };
  }
};

// 10. Ward Ratio (Patient vs Doctor)
export const getIpdWardRatio = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT 
        w.name AS label, 
        COUNT(i.an) AS patient_count, 
        COUNT(DISTINCT i.admdoctor) AS doctor_count,
        ROUND(COUNT(i.an) * 1.0 / NULLIF(COUNT(DISTINCT i.admdoctor), 0), 3) AS ratio
      FROM ipt i
      LEFT JOIN ward w ON w.ward = i.ward
      WHERE i.dchdate IS NULL AND i.regdate BETWEEN '${startDate}' AND '${endDate}'
      GROUP BY i.ward, w.name
      ORDER BY patient_count DESC
      LIMIT 10
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdWardRatio error:', e);
    return { data: [] };
  }
};

// 14. Total Bed Days
export const getIpdTotalBedDays = async (connectionConfig: any, startDate: string, endDate: string) => {
  try {
    const sql = `
      SELECT
        COUNT(DISTINCT was.ward_admit_snapshot_id) as cc
      FROM
        ward_admit_snapshot was
        INNER JOIN ipt ON ipt.an = was.an
      WHERE ipt.dchdate between '${startDate}' and '${endDate}'
    `;
    return await executeSqlViaApi(sql, connectionConfig);
  } catch (e) {
    console.error('getIpdTotalBedDays error:', e);
    return { data: [{ cc: 0 }] };
  }
};