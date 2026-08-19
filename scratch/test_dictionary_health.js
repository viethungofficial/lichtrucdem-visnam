const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../scripts/games/noitu-dict.js');
const content = fs.readFileSync(filePath, 'utf8');

const startIdx = content.indexOf('const RAW_DICT = {');
let braceCount = 0;
let endIdx = -1;
for (let i = startIdx + 'const RAW_DICT = '.length; i < content.length; i++) {
  if (content[i] === '{') braceCount++;
  else if (content[i] === '}') {
    braceCount--;
    if (braceCount === 0) {
      endIdx = i;
      break;
    }
  }
}

const rawDictStr = content.substring(startIdx + 'const RAW_DICT ='.length, endIdx + 1);
const rawDict = Function(`return ${rawDictStr}`)();

console.log('--- Dictionary Health Check ---');

// Check 1: Check presence of "hạt giấy" (key: hạt, value: giấy)
const hatList = rawDict['hạt'] || [];
const hasHatGiay = hatList.includes('giấy');
console.log('Check "hạt giấy":', hasHatGiay ? 'PASSED (Found "giấy" in "hạt" list)' : 'FAILED');

// Check 2: Check presence of "điểm thi" (key: điểm, value: thi)
const diemList = rawDict['điểm'] || [];
const hasDiemThi = diemList.includes('thi');
console.log('Check "điểm thi":', hasDiemThi ? 'PASSED (Found "thi" in "điểm" list)' : 'FAILED');

// Check 3: Check that old-style tone mark keys are NOT present
const oldStyleKeys = ['hoà', 'khoẻ', 'thuỷ', 'tuỳ'];
let oldKeysCount = 0;
for (const oldKey of oldStyleKeys) {
  if (rawDict[oldKey]) {
    console.log(`Error: Found old-style key "${oldKey}" in dictionary!`);
    oldKeysCount++;
  }
}
console.log('Check old-style keys:', oldKeysCount === 0 ? 'PASSED (No old-style keys found)' : 'FAILED');

// Check 4: Check that new-style standard keys ARE present
const newStyleKeys = ['hòa', 'khỏe', 'thủy', 'tùy'];
let newKeysCount = 0;
for (const newKey of newStyleKeys) {
  if (rawDict[newKey]) {
    newKeysCount++;
  } else {
    console.log(`Error: Standard key "${newKey}" is missing!`);
  }
}
console.log('Check standard keys:', newKeysCount === 4 ? 'PASSED (All standard keys found)' : 'FAILED');

// Check 5: Check that values of "hòa" contain "bình"
const hoaList = rawDict['hòa'] || [];
console.log('Check "hòa" list has "bình":', hoaList.includes('bình') ? 'PASSED' : 'FAILED');

// Check 6: Check for any old-style tone marks in values
// Ngoại lệ: oa/oe/uy CÓ phụ âm cuối theo sau (VD "toàn", "hoàng", "xuýt") thì
// dấu ở nguyên âm thứ 2 mới là ĐÚNG chính tả - không phải kiểu cũ.
let oldValuesCount = 0;
const oldVowels = ['oà', 'oá', 'oả', 'oã', 'oạ', 'oè', 'oé', 'oẻ', 'oẽ', 'oẹ', 'uỳ', 'uý', 'uỷ', 'uỹ', 'uỵ'];
const ALL_VOWELS = 'aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵ';
for (const [k, list] of Object.entries(rawDict)) {
  for (const v of list) {
    const isQ = v.toLowerCase().startsWith('q');
    for (const ov of oldVowels) {
      const idx = v.indexOf(ov);
      if (idx !== -1) {
        if (isQ && (ov.startsWith('uỳ') || ov.startsWith('uý') || ov.startsWith('uỷ') || ov.startsWith('uỹ') || ov.startsWith('uỵ'))) {
          continue; // Ngoại lệ quỳ, quý...
        }
        const after = v[idx + 2];
        // "oai"/"oay": dau LUON o "a" bat ke co phu am cuoi hay khong -> khong phai loi kieu cu
        if ((ov.startsWith('o')) && (after === 'i' || after === 'y')) {
          continue;
        }
        if (after && !ALL_VOWELS.includes(after)) {
          continue; // Có phụ âm cuối -> đây là dạng ĐÚNG, không phải lỗi kiểu cũ
        }
        console.log(`Error: Value "${v}" under key "${k}" contains old tone mark "${ov}"!`);
        oldValuesCount++;
      }
    }
  }
}
console.log('Check old-style values:', oldValuesCount === 0 ? 'PASSED (No old-style tone marks in values)' : 'FAILED');