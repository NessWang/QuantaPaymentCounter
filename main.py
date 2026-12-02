#製作exe檔指令：
#pyinstaller main.py --onedir --noconsole --icon=assets/Dog.ico --add-data "assets;assets"

import tkinter as tk
from tkinter import messagebox
import os
import sys
import subprocess
import math

def resource_path(relative_path):
    """取得資源的絕對路徑，支援開發與打包執行"""
    try:
        # PyInstaller 解壓後的臨時資料夾
        base_path = sys._MEIPASS
    except AttributeError:
        # 開發時的資料夾
        base_path = os.path.dirname(os.path.abspath(__file__))

    return os.path.join(base_path, relative_path)

APP_DIR = os.path.dirname(sys.executable) if getattr(sys, 'frozen', False) else os.path.dirname(os.path.abspath(__file__))
CONFIG_FILE = os.path.join(APP_DIR, 'config.txt')

def read_settings():
    values = {}
    try:
        with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
            for line in f:
                if '=' in line:
                    key, value = line.strip().split('=', 1)
                    values[key] = value
    except (OSError, UnicodeError):
        pass
    try:
        saved_payment = float(values.get('payment', ''))
        if not math.isfinite(saved_payment) or saved_payment <= 0:
            saved_payment = None
    except (TypeError, ValueError):
        saved_payment = None
    saved_transport_bus = values.get('transport_bus', '0').lower() in ('1', 'true', 'yes', 'on')
    return saved_payment, saved_transport_bus

def write_settings(new_payment, rides_transport_bus):
    with open(CONFIG_FILE, 'w', encoding='utf-8') as f:
        f.write(f"payment={new_payment:g}\n")
        f.write(f"transport_bus={1 if rides_transport_bus else 0}\n")

# ==== Step 3: 若未設定，跳出視窗輸入 ====
payment, transport_bus = read_settings()

if payment is None or payment <= 0:
    def on_submit():
        try:
            entered_value = float(entry.get().strip().replace(',', ''))
            if not math.isfinite(entered_value) or entered_value <= 0:
                raise ValueError
            write_settings(entered_value, transport_bus)
            root.destroy()
            subprocess.Popen([sys.executable] + sys.argv, shell=True)
        except ValueError:
            messagebox.showerror("輸入錯誤", "請輸入大於 0 的有效月薪數字")

    root = tk.Tk()
    root.title("首次執行 - 請輸入底薪")
    root.geometry("300x120")
    root.iconbitmap(resource_path("assets/Dog.ico"))

    label = tk.Label(root, text="請輸入你的月薪（可含小數）：")
    label.pack(pady=5)

    entry = tk.Entry(root)
    entry.pack(pady=5)
    entry.focus()

    submit_button = tk.Button(root, text="確認", command=on_submit)
    submit_button.pack(pady=5)
    root.bind('<Return>', lambda event: on_submit())

    root.mainloop()
    sys.exit()

# ==== Step 4: 接下來寫你原本的主程式 ====

from tkinter import *
from tkinter import ttk
import time

# 工資相關計算。搭乘交通車時不計 600 元交通補助。
transport = 600
lunch_allowance = 1210
dinner_allowance = 720
base_salary = 0
paymentday = paymentsec = 0
paymentadd33day = paymentadd33sec = 0
paymentadd66day = paymentadd66sec = 0

def recalculate_rates():
    global transport, base_salary, paymentday, paymentsec
    global paymentadd33day, paymentadd33sec, paymentadd66day, paymentadd66sec
    transport = 0 if transport_bus else 600
    base_salary = payment + transport + lunch_allowance + dinner_allowance
    paymentday = payment / 22
    paymentsec = paymentday / 9 / 3600
    paymentadd33day = ((base_salary / 240) * (4 / 3)) * 2
    paymentadd33sec = (base_salary / 240) * (4 / 3) / 3600
    paymentadd66day = ((base_salary / 240) * (5 / 3)) * 2
    paymentadd66sec = (base_salary / 240) * (5 / 3) / 3600

recalculate_rates()

def calculate_earnings(elapsed_seconds, turbo=False):
    """Return the capped daily earnings and current per-second rate."""
    elapsed = max(0.0, elapsed_seconds)
    if turbo:
        rate = (base_salary / 240) * 2 / 3600
        return elapsed * rate, rate
    if elapsed > 41400:
        return paymentday + paymentadd33day + (elapsed - 41400) * paymentadd66sec, paymentadd66sec
    if elapsed > 34200:
        return paymentday + (elapsed - 34200) * paymentadd33sec, paymentadd33sec
    if elapsed > 32400:
        return paymentday, 0.0
    return elapsed * paymentsec, paymentsec

# 全域變數
overtime_hours = 0.0
has_started = False
has_ended = False
selected_ot_button = None  # 紀錄目前選的按鈕
shutdown_counting = False
shutdown_after_id = None
flag1 = flag2 = flag3 = False
last_progress = 0  # 避免進度條歸零
show_per_sec = True  # 預設顯示
turbo_mode = False #星期六加班模式

FONT_DEFAULT = ("微軟正黑體", 12)
FONT_BOLD = ("微軟正黑體", 15, "bold")
FONT_BOLD_LARGE = ("微軟正黑體", 20, "bold")
FONT_BUTTON = ("微軟正黑體", 10, "bold")

def get_work_and_off_times():
    try:
        wh = work_hour.get()
        wm = work_minute.get()
        wuh = int(workup_hour.get())
        wum = int(workup_minute.get())
    except ValueError:
        return None, None
    today_str = time.strftime('%Y-%m-%d')

    # 判斷下班時間是否為隔日（00）
    if wh == '00':
        # 隔日，加一天
        off_date = time.localtime(time.mktime(time.strptime(today_str, "%Y-%m-%d")) + 86400)
        off_str = f"{off_date.tm_year}-{off_date.tm_mon:02d}-{off_date.tm_mday:02d} 00:{wm}:00"
    else:
        off_str = f"{today_str} {wh}:{wm}:00"

    up_str = f"{today_str} {wuh:02d}:{wum:02d}:00"

    try:
        off_time = time.mktime(time.strptime(off_str, "%Y-%m-%d %H:%M:%S"))
        up_time = time.mktime(time.strptime(up_str, "%Y-%m-%d %H:%M:%S"))
    except Exception:
        return None, None
    return off_time, up_time

def start_shutdown_timer():
    global shutdown_counting, shutdown_after_id
    shutdown_counting = True

    def countdown_and_blink(countdown):
        global shutdown_after_id, shutdown_counting
        if countdown < 0:
            shutdown_counting = False
            shutdown_after_id = None
            shutdown_label.config(text="倒數結束")
            set_led_color('gray')
            tk_obj.quit()  # 自動關閉視窗（或用 tk_obj.after(0, tk_obj.destroy)）
            return
        color = 'red' if countdown % 2 == 0 else 'white'
        set_led_color(color)
        shutdown_label.config(text=f"{countdown}")
        shutdown_after_id = tk_obj.after(1000, countdown_and_blink, countdown - 1)

    countdown_and_blink(300)

def stop_shutdown_timer():
    global shutdown_after_id, shutdown_counting
    if shutdown_after_id is not None:
        tk_obj.after_cancel(shutdown_after_id)
        shutdown_after_id = None
    shutdown_counting = False
    flag1 = flag2 = flag3 = False
    shutdown_label.config(text="")
    set_led_color('green')

def update_countdown():
    global has_ended, flag1, flag2, flag3, last_progress
    if not has_started or has_ended:
        return  # 不重設進度條為0，避免閃爍

    now = time.time()
    off_time, up_time = get_work_and_off_times()
    if off_time is None or up_time is None:
        down_label.config(text="時間格式錯誤")
        return

    diff = int(off_time - now) + 1

    if diff == 3:
        flag1 = True
    elif diff == 2:
        flag2 = True
    elif diff == 1:
        flag3 = True

    if flag1 and flag2 and flag3 and not shutdown_counting:
        start_shutdown_timer()

    if diff <= 0:
        down_label.config(text="已到下班時間")
        has_ended = True
        progress_var.set(100)
        last_progress = 100
        set_led_color('gray')
        update_money()  # 到點時結算到下班秒數，之後不再累加
    else:
        h = diff // 3600
        m = (diff % 3600) // 60
        s = diff % 60
        down_label.config(text=f"{h:02d}時{m:02d}分{s:02d}秒")
        total_sec = off_time - up_time
        elapsed_sec = now - up_time
        if elapsed_sec < 0:
            elapsed_sec = 0
        progress = int((elapsed_sec / total_sec) * 100) if total_sec > 0 else 0
        progress = min(progress, 100)
        if progress != last_progress:
            progress_var.set(progress)
            last_progress = progress
        set_led_color('green')
        tk_obj.after(1000, update_countdown)

def update_money():
    global has_ended
    if not has_started:
        return
    now = time.time()
    off_time, up_time = get_work_and_off_times()
    if off_time is None or up_time is None:
        return
    duration = max(0.0, off_time - up_time)
    elapsed = min(duration, max(0.0, now - up_time))
    money, rate = calculate_earnings(elapsed, turbo_mode)
    money_label.config(text=f"${money:.2f}")
    if show_per_sec:
        per_sec_label.config(text=f"${rate:.2f}/sec")
    if now >= off_time:
        return
    if not has_ended:
        tk_obj.after(100, update_money)

def refresh_current_time():
    curr_time.config(text=time.strftime('%Y-%m-%d %H:%M:%S'))
    tk_obj.after(1000, refresh_current_time)

def set_overtime(hour, button):
    global overtime_hours, selected_ot_button, has_ended, last_progress
    stop_shutdown_timer()  # <<< 停止倒數關閉
    overtime_hours = hour
    has_ended = False
    last_progress = 0
    # 將之前選的按鈕還原顏色
    if selected_ot_button:
        selected_ot_button.config(bg='#4CAF50')
    # === 依加班時數決定「選中後」顏色 ===
    if hour > 4.0:
        button.config(bg='#d32f2f')   # 超過 4 小時 → 紅色
    else:
        button.config(bg='#00e600')   # 一般 → 亮綠色

    selected_ot_button = button

    try:
        wuh = int(workup_hour.get())
        wum = int(workup_minute.get())
    except ValueError:
        return
    base_hours = 9.0
    if hour > 0:
        base_hours += 0.5 + hour
    total_sec = base_hours * 3600
    up_time = time.mktime(time.strptime(f"{time.strftime('%Y-%m-%d')} {wuh:02d}:{wum:02d}:00", "%Y-%m-%d %H:%M:%S"))
    new_off_time = up_time + total_sec
    new_off_struct = time.localtime(new_off_time)
    work_hour.set(f"{new_off_struct.tm_hour:02d}")
    work_minute.set(f"{new_off_struct.tm_min:02d}")
    start_all()  # 加班時間改變後自動重啟

def toggle_turbo():
    global turbo_mode

    # 若要開啟 Turbo mode，先確認
    if not turbo_mode:
        result = messagebox.askyesno(
            "警告",
            "週六加班有害健康，是否確定執行？"
        )
        if not result:
            return  # 使用者選否，什麼都不做

        turbo_mode = True
        turbo_btn.config(
            text="Turbo mode",
            bg="#c62828"
        )
    else:
        # 關閉不需要確認
        turbo_mode = False
        turbo_btn.config(
            text="Turbo mode",
            bg="#455a64"
        )


def clean_and_start():
    global overtime_hours, has_started, has_ended, selected_ot_button
    global flag1, flag2, flag3
    overtime_hours = 0.0
    has_started = True
    has_ended = False
    flag1 = False
    flag2 = False
    flag3 = False
    stop_shutdown_timer()  # 停止倒數關閉紅燈閃爍，指示燈變綠

    if selected_ot_button:
        selected_ot_button.config(bg='#4CAF50')
    selected_ot_button = None
    try:
        wuh = int(workup_hour.get())
        wum = int(workup_minute.get())
    except ValueError:
        return
    today_str = time.strftime('%Y-%m-%d')
    up_time = time.mktime(time.strptime(f"{today_str} {wuh:02d}:{wum:02d}:00", "%Y-%m-%d %H:%M:%S"))
    nine_hours_later = up_time + 9 * 3600
    eighteen_time = time.mktime(time.strptime(f"{today_str} 18:00:00", "%Y-%m-%d %H:%M:%S"))
    off_time = min(nine_hours_later, eighteen_time)
    off_struct = time.localtime(off_time)
    work_hour.set(f"{off_struct.tm_hour:02d}")
    work_minute.set(f"{off_struct.tm_min:02d}")
    start_all()

def start_all():
    global has_started, has_ended
    has_started = True
    has_ended = False
    now = time.time()
    off_time, up_time = get_work_and_off_times()
    if off_time is None or up_time is None:
        return

    if now >= off_time:
        # 已超過下班時間，直接計算薪資並顯示，不啟動倒數
        money, rate = calculate_earnings(max(0.0, off_time - up_time), turbo_mode)
        money_label.config(text=f"${money:.2f}")
        if show_per_sec:
            per_sec_label.config(text=f"${rate:.2f}/sec")
        down_label.config(text="已到下班時間")
        has_ended = True
        progress_var.set(100)
        set_led_color('gray')
        return

    # 尚未到下班時間，開始正常倒數與薪資計算
    update_countdown()
    update_money()

def open_settings():
    settings_win = Toplevel(tk_obj)
    settings_win.title("薪資與交通車設定")
    settings_win.geometry("330x210")
    settings_win.resizable(False, False)
    settings_win.config(bg="white")
    settings_win.iconbitmap(resource_path("assets/Dog.ico"))
    settings_win.transient(tk_obj)
    settings_win.grab_set()

    Label(settings_win, text="月薪（新台幣）", bg="white", font=FONT_BOLD).pack(anchor="w", padx=18, pady=(16, 4))
    salary_entry = Entry(settings_win, font=FONT_DEFAULT)
    salary_entry.insert(0, f"{payment:g}")
    salary_entry.pack(fill="x", padx=18)
    bus_var = tk.BooleanVar(value=transport_bus)
    ttk.Checkbutton(
        settings_win,
        text="我有搭乘交通車（不計 $600 交通費補助）",
        variable=bus_var,
    ).pack(anchor="w", padx=18, pady=12)

    def save_settings():
        global payment, transport_bus
        try:
            new_payment = float(salary_entry.get().strip().replace(',', ''))
            if not math.isfinite(new_payment) or new_payment <= 0:
                raise ValueError
        except ValueError:
            messagebox.showerror("輸入錯誤", "請輸入大於 0 的有效月薪數字", parent=settings_win)
            return
        payment = new_payment
        transport_bus = bus_var.get()
        try:
            write_settings(payment, transport_bus)
        except OSError as error:
            messagebox.showerror("儲存失敗", f"無法寫入設定檔：{error}", parent=settings_win)
            return
        recalculate_rates()
        settings_win.destroy()
        start_all()

    action_row = Frame(settings_win, bg="white")
    action_row.pack(fill="x", padx=18, pady=(0, 16))
    Button(action_row, text="取消", command=settings_win.destroy).pack(side="right", padx=(8, 0))
    Button(action_row, text="儲存", command=save_settings, bg="#4CAF50", fg="white").pack(side="right")
    salary_entry.focus_set()
    salary_entry.bind("<Return>", lambda _event: save_settings())

#檢查有無輸入Payment
def check_payment():
    try:
        if float(payment) <= 0:
            raise ValueError
    except:
        warning_win = Toplevel()
        warning_win.title("警告")
        warning_win.geometry("280x120")
        warning_win.resizable(False, False)
        warning_win.config(bg="white")
        warning_win.iconbitmap(resource_path("assets/Dog.ico"))

        Label(warning_win, text="⚠ 請先正確設定月薪金額！", font=("微軟正黑體", 12), fg="red", bg="white").pack(pady=20)

        Button(warning_win, text="關閉", font=("微軟正黑體", 10), width=10,
               bg="#d32f2f", fg="white", command=warning_win.destroy).pack()

        # 暫停主視窗直到使用者關閉此視窗
        warning_win.transient(tk_obj)
        warning_win.grab_set()
        tk_obj.wait_window(warning_win)
# GUI
tk_obj = Tk()
tk_obj.geometry('365x430')
tk_obj.resizable(0, 0)
tk_obj.config(bg='white')
tk_obj.title('廣達下班倒數計時')
tk_obj.iconbitmap(resource_path("assets/Dog.ico"))  # 請自行放置icon路徑或註解此行


# 美化圓形指示燈，改用 Canvas
led_canvas = Canvas(tk_obj, width=20, height=20, bg='white', highlightthickness=0)
led_canvas.place(x=10, y=5)
led_circle = led_canvas.create_oval(2, 2, 18, 18, fill='green', outline='gray')

def set_led_color(color):
    led_canvas.itemconfig(led_circle, fill=color)

shutdown_label = Label(tk_obj, text='', font=('微軟正黑體', 10), fg='red', bg='white')
shutdown_label.place(x=10, y=28)

Label(tk_obj, text='下班倒數計時', font=FONT_BOLD_LARGE, bg='white').pack()
settings_btn = Button(tk_obj, text='⚙', font=('微軟正黑體', 14), command=open_settings, relief='flat', bg='white')
settings_btn.place(x=320, y=4, width=35, height=30)
Label(tk_obj, font=FONT_BOLD, text='當前時間：', bg='white').place(x=15, y=50)
curr_time = Label(tk_obj, font=FONT_DEFAULT, text='', fg='gray25', bg='white')
curr_time.place(x=120, y=52)

Label(tk_obj, font=FONT_BOLD, text='上班時間：', bg='white').place(x=15, y=85)
workup_hour = StringVar()
workup_minute = StringVar()
hour_choices = [f"{h:02d}" for h in range(7, 18)]  # 上班時段7~17點
minute_choices = [f"{m:02d}" for m in range(60)]
ttk.Combobox(tk_obj, textvariable=workup_hour, values=hour_choices, width=3, state='readonly', font=FONT_DEFAULT).place(x=125, y=90)
ttk.Combobox(tk_obj, textvariable=workup_minute, values=minute_choices, width=3, state='readonly', font=FONT_DEFAULT).place(x=170, y=90)
workup_hour.set('07')
workup_minute.set('00')

Label(tk_obj, font=FONT_BOLD, text='下班時間：', bg='white').place(x=15, y=120)
work_hour = StringVar()
work_minute = StringVar()
hour_choices_full = [f"{h:02d}" for h in range(7, 24)] + ['00']  # 下班時段7~23點 + 00(隔日)

# 下班時間時、分 Combobox 改成變數，並綁定事件觸發 start_all
cb_wh = ttk.Combobox(tk_obj, textvariable=work_hour, values=hour_choices_full, width=3, state='readonly', font=FONT_DEFAULT)
cb_wh.place(x=125, y=125)
cb_wh.bind("<<ComboboxSelected>>", lambda e: start_all())

cb_wm = ttk.Combobox(tk_obj, textvariable=work_minute, values=minute_choices, width=3, state='readonly', font=FONT_DEFAULT)
cb_wm.place(x=170, y=125)
cb_wm.bind("<<ComboboxSelected>>", lambda e: start_all())

work_hour.set('16')
work_minute.set('00')

# 跨日提示
cross_day_label = Label(tk_obj, font=("微軟正黑體", 10), text="", fg='red', bg='white')
cross_day_label.place(x=235, y=130)

Label(tk_obj, font=FONT_BOLD, text='剩餘時間：', bg='white').place(x=15, y=160)
down_label = Label(tk_obj, font=("微軟正黑體", 16), text='00時00分00秒', fg='gray25', bg='white')
down_label.place(x=125, y=160)

Label(tk_obj, font=FONT_BOLD, text='今日錢錢：', bg='white').place(x=15, y=195)
money_label = Label(tk_obj, font=("微軟正黑體", 16), text='$0.00', fg='gray25', bg='white')
money_label.place(x=125, y=195)
# 新增「每秒賺多少錢」顯示
per_sec_label = Label(tk_obj, font=("微軟正黑體", 10), text='$0.00/sec', fg='gray40', bg='white')
per_sec_label.place(x=235, y=205)

def toggle_per_sec():
    global show_per_sec
    show_per_sec = not show_per_sec
    if show_per_sec:
        per_sec_label.place(x=235, y=205)  # 再放回去
        toggle_btn.config(text='隱藏每秒')
    else:
        per_sec_label.place_forget()  # 隱藏
        toggle_btn.config(text='顯示每秒')

toggle_btn = Button(tk_obj, text='隱藏每秒', font=("微軟正黑體", 8), command=toggle_per_sec)
toggle_btn.place(x=307, y=204)

Label(tk_obj, text='加班：', font=FONT_BOLD, bg='white').place(x=15, y=230)
btn_frame = Frame(tk_obj, bg='white')
btn_frame.place(x=75, y=230)

ot_hours = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0]
ot_buttons = []
for i, h in enumerate(ot_hours):
    def make_lambda(hh=h, btn_idx=i):
        return lambda: set_overtime(hh, ot_buttons[btn_idx])

    btn = Button(
        btn_frame,
        text=f"+{h}h",
        width=5,
        font=FONT_BUTTON,
        bg='#4CAF50',
        fg='white',
        relief='flat'
    )
    btn.config(command=make_lambda())

    # ===== 排版規則 =====
    if i < 4:
        row = 0
        col = i
    else:
        row = 1
        col = i - 4

    btn.grid(row=row, column=col, padx=2, pady=2)
    ot_buttons.append(btn)
    turbo_btn = Button(
    tk_obj,
    text="Turbo mode",
    font=FONT_BUTTON,
    width=10,
    bg="#455a64",
    fg="white",
    relief="flat",
    command=toggle_turbo
)
turbo_btn.place(x=77, y=300)
start_btn = Button(tk_obj, text='START', bd=5, command=start_all,
                   bg='#4CAF50', fg='white', font=FONT_BUTTON, relief='flat')
start_btn.place(x=105, y=340)

clean_btn = Button(tk_obj, text='CLEAN', bd=5, command=clean_and_start,
                   bg='#f57c00', fg='white', font=FONT_BUTTON, relief='flat')
clean_btn.place(x=185, y=340)

progress_var = IntVar()
progress_bar = ttk.Progressbar(tk_obj, orient=HORIZONTAL, length=300, mode='determinate', variable=progress_var)
progress_bar.place(x=30, y=390)

def update_cross_day_label():
    # 判斷是否跨日
    wh = work_hour.get()
    if wh == '00':
        cross_day_label.config(text="(已跨日)")
    else:
        cross_day_label.config(text="")
    tk_obj.after(1000, update_cross_day_label)

update_cross_day_label()
refresh_current_time()
check_payment()  # 啟動前檢查 payment 是否正確
tk_obj.mainloop()

