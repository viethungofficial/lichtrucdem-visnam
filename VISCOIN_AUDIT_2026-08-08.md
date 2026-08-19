# Báo cáo kiểm tra VisCoin — 08/08/2026

Nguồn: `ky-thuat-02-default-rtdb-export (11).json`, xuất lúc 18:46:23 ngày 08/08/2026 (UTC+7).

## Nguyên tắc phân loại

- “Nghi vấn cao” là dữ liệu có nhiều dấu hiệu độc lập: timestamp tương lai, chuỗi số dư đứt, nhiều thao tác vượt giới hạn và số dư không có sổ cái.
- “Cần đối soát” không đồng nghĩa với gian lận; có thể do lỗi ghi giao dịch hoặc lịch sử đã bị dọn.
- Không kết luận trách nhiệm cá nhân chỉ từ snapshot vì Rules cũ cho phép tài khoản ẩn danh sửa dữ liệu của tài khoản khác.

## Nghi vấn cao

### Nguyễn Văn Anh Tuấn (`acc_t6`)

- Số dư: 153.297 VisCoin.
- 44 giao dịch còn lưu có tổng biến động +22.347; chênh 130.950 chưa có sổ cái giải trình.
- 14 điểm đứt chuỗi `balanceAfter`; tổng các bước nhảy tăng không có giao dịch là 64.250.
- 43/44 giao dịch mang thời gian sau thời điểm file được xuất.
- 39 lượt vòng quay cứu trợ; 35 lượt cách lượt trước dưới 4 giờ.
- Có nhiều nhóm quay liên tiếp chỉ cách nhau vài giây và có giao dịch jackpot.

Kết luận: đóng băng số dư và đối soát thủ công trước khi mở lại.

## Cần đối soát, chưa đủ căn cứ kết luận gian lận

### Phan Viết Hưng (`acc_h8`)

- Số dư: 101.000 VisCoin.
- Có các ván Chọn Team cược lớn 15.100 và 30.200; bản ghi trừ tiền cược tương ứng không còn trong `transactions`.
- Snapshot cho thấy ván thua 30.200 đã làm số dư giảm từ 130.200 xuống 100.000; sau đó nhận 1.000 từ vòng quay, thành 101.000. Không thấy lần hoàn 30.200 sau ván thua trong dữ liệu hiện có.
- Các timestamp tương lai có thể do một client khác đẩy đồng hồ của bàn chung, nên chưa thể quy trách nhiệm cho tài khoản này.

### Nguyễn Văn Dũng (`acc_d10`)

- Số dư: 20.200 VisCoin.
- Có ván thắng cược 10.000 và ván kế tiếp thua 10.000; bản ghi trừ tiền cược không còn trong `transactions`.
- Snapshot thể hiện ván thua đã trừ số dư từ 62.844 xuống 52.844. Không thấy hoàn 10.000 sau ván thua trong dữ liệu hiện có.
- Cần đối chiếu log Firebase/Audit Log nếu có.

## Chưa nên đưa vào danh sách gian lận

Các tài khoản còn lại có số dư không khớp tổng giao dịch đang lưu, nhưng hệ thống có cơ chế dọn giao dịch cũ và snapshot thiếu sổ cái đầy đủ. Chỉ riêng chênh lệch này không đủ để quy kết.

## Lỗi Chọn Team đã xác định

Luồng cũ trừ ví, sau đó gửi riêng request lưu vé cược và request ghi transaction. Nếu request thứ hai bị chặn trong Network tab, vé cược vẫn tồn tại nhưng khối xử lý lỗi hoàn tiền. Bản vá chuyển lưu vé cược và transaction thành một `update` đa đường dẫn nguyên tử; game vẫn bị khóa ở Rules cho tới khi có backend đáng tin cậy.
