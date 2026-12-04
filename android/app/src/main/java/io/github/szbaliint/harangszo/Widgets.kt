package io.github.szbaliint.harangszo

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.Locale

/**
 * The four home-screen widgets, drawn from the stored snapshot (SnapshotStore) with the current time (WidgetLogic).
 * They are redrawn when the app sends a snapshot, every 30 minutes (updatePeriodMillis), at the next moment one of
 * them changes (an inexact alarm: no exact-alarm permission), and when the clock or time zone changes.
 */
object Widgets {
    private const val ACTION_TICK = "io.github.szbaliint.harangszo.WIDGET_TICK"

    fun refresh(context: Context) {
        val app = context.applicationContext
        val mgr = AppWidgetManager.getInstance(app)
        val snap = SnapshotStore.load(app)
        val now = LocalDateTime.now()
        val zone = ZoneId.systemDefault()
        val lang = if (Locale.getDefault().language == "hu") "hu" else "en"
        var any = false
        for (id in ids(app, mgr, NextMassWidget::class.java)) { any = true; mgr.updateAppWidget(id, card(app, WidgetLogic.nextMassCard(snap, now, zone, lang))) }
        for (id in ids(app, mgr, ConfessionWidget::class.java)) { any = true; mgr.updateAppWidget(id, card(app, WidgetLogic.confessionCard(snap, now, zone, lang))) }
        for (id in ids(app, mgr, SavedWidget::class.java)) {
            any = true
            mgr.updateAppWidget(id, saved(app, WidgetLogic.savedBoard(snap, now, zone, lang, rowsFor(mgr.getAppWidgetOptions(id)))))
        }
        for (id in ids(app, mgr, GospelWidget::class.java)) { any = true; mgr.updateAppWidget(id, gospel(app, WidgetLogic.gospel(snap, now, zone, lang))) }
        schedule(app, if (any) WidgetLogic.nextChange(snap, now, zone).atZone(zone).toInstant().toEpochMilli() else null)
    }

    private fun ids(context: Context, mgr: AppWidgetManager, cls: Class<*>): IntArray = mgr.getAppWidgetIds(ComponentName(context, cls))

    /** As many saved rows as the widget is tall: about 44dp each under the 40dp title (2 on a 4x2, up to 5). */
    private fun rowsFor(options: Bundle?): Int {
        val h = options?.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) ?: 0
        return if (h <= 0) 3 else ((h - 40) / 45).coerceIn(1, 5)
    }

    /* ---------- Taps ---------- */

    private fun openApp(context: Context): PendingIntent =
        PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** Opens the app at that church (each church its own PendingIntent: the data URI tells them apart). */
    private fun openChurch(context: Context, id: Long): PendingIntent {
        val i = Intent(context, MainActivity::class.java)
            .setAction(MainActivity.ACTION_OPEN_CHURCH)
            .setData(Uri.parse("harangszo-widget://church/$id"))
            .putExtra(MainActivity.EXTRA_CHURCH, id)
        return PendingIntent.getActivity(context, 1, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** The day's page on igenaptar.katolikus.hu (SnapshotParser lets no other link through). */
    private fun openLink(context: Context, url: String): PendingIntent =
        PendingIntent.getActivity(context, 2, Intent(Intent.ACTION_VIEW, Uri.parse(url)).addCategory(Intent.CATEGORY_BROWSABLE),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /* ---------- Views ---------- */

    private fun chip(v: RemoteViews, viewId: Int, c: WidgetLogic.Chip?, context: Context) {
        if (c == null) { v.setViewVisibility(viewId, View.GONE); return }
        v.setViewVisibility(viewId, View.VISIBLE)
        v.setTextViewText(viewId, c.text)
        val (bg, fg) = when (c.kind) {
            WidgetLogic.ChipKind.GO -> R.drawable.chip_go to R.color.on_amber
            WidgetLogic.ChipKind.NOW -> R.drawable.chip_now to R.color.on_now
            WidgetLogic.ChipKind.REST -> R.drawable.chip_rest to R.color.on_board_soft
        }
        v.setInt(viewId, "setBackgroundResource", bg)
        v.setTextColor(viewId, context.getColor(fg))
    }

    private fun card(context: Context, c: WidgetLogic.Card): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_card)
        val shown = c.time != null
        for (id in intArrayOf(R.id.w_chip, R.id.w_time, R.id.w_name, R.id.w_meta)) v.setViewVisibility(id, if (shown) View.VISIBLE else View.GONE)
        for (id in intArrayOf(R.id.w_title, R.id.w_message)) v.setViewVisibility(id, if (shown) View.GONE else View.VISIBLE)
        if (shown) {
            chip(v, R.id.w_chip, c.chip, context)
            v.setTextViewText(R.id.w_time, c.time)
            v.setTextViewText(R.id.w_name, c.name)
            v.setTextViewText(R.id.w_meta, c.meta)
            v.setContentDescription(R.id.w_root, listOfNotNull(c.time, c.name, c.meta, c.chip?.text).joinToString(", "))
        } else {
            v.setTextViewText(R.id.w_title, c.title)
            v.setTextViewText(R.id.w_message, c.message)
            v.setContentDescription(R.id.w_root, "${c.title}. ${c.message}")
        }
        v.setOnClickPendingIntent(R.id.w_root, c.churchId?.let { openChurch(context, it) } ?: openApp(context))
        return v
    }

    private val ROWS = intArrayOf(R.id.w_row0, R.id.w_row1, R.id.w_row2, R.id.w_row3, R.id.w_row4)
    private val DIVS = intArrayOf(0, R.id.w_div1, R.id.w_div2, R.id.w_div3, R.id.w_div4)
    private val TIMES = intArrayOf(R.id.w_row0_time, R.id.w_row1_time, R.id.w_row2_time, R.id.w_row3_time, R.id.w_row4_time)
    private val NAMES = intArrayOf(R.id.w_row0_name, R.id.w_row1_name, R.id.w_row2_name, R.id.w_row3_name, R.id.w_row4_name)
    private val SUBS = intArrayOf(R.id.w_row0_sub, R.id.w_row1_sub, R.id.w_row2_sub, R.id.w_row3_sub, R.id.w_row4_sub)
    private val CHIPS = intArrayOf(R.id.w_row0_chip, R.id.w_row1_chip, R.id.w_row2_chip, R.id.w_row3_chip, R.id.w_row4_chip)

    private fun saved(context: Context, b: WidgetLogic.Board): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_saved)
        v.setTextViewText(R.id.w_title, b.title)
        v.setViewVisibility(R.id.w_message, if (b.message != null) View.VISIBLE else View.GONE)
        if (b.message != null) v.setTextViewText(R.id.w_message, b.message)
        for (n in ROWS.indices) {
            val r = b.rows.getOrNull(n)
            v.setViewVisibility(ROWS[n], if (r != null) View.VISIBLE else View.GONE)
            if (n > 0) v.setViewVisibility(DIVS[n], if (r != null) View.VISIBLE else View.GONE)
            if (r == null) continue
            v.setTextViewText(TIMES[n], r.time)
            v.setTextViewText(NAMES[n], r.name)
            v.setTextViewText(SUBS[n], r.sub)
            chip(v, CHIPS[n], r.chip, context)
            v.setContentDescription(ROWS[n], listOfNotNull(r.time, r.name, r.sub, r.chip?.text).joinToString(", "))
            v.setOnClickPendingIntent(ROWS[n], openChurch(context, r.churchId))
        }
        v.setOnClickPendingIntent(R.id.w_root, openApp(context))
        return v
    }

    private fun gospel(context: Context, g: WidgetLogic.Gospel): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget_gospel)
        v.setTextViewText(R.id.w_title, g.title)
        v.setTextViewText(R.id.w_line, g.line)
        v.setViewVisibility(R.id.w_line, if (g.line.isNotEmpty()) View.VISIBLE else View.GONE)
        v.setContentDescription(R.id.w_root, listOf(g.title, g.line).filter { it.isNotEmpty() }.joinToString(". "))
        v.setOnClickPendingIntent(R.id.w_root, g.url?.let { openLink(context, it) } ?: openApp(context))
        return v
    }

    /* ---------- The next redraw ---------- */

    private fun tick(context: Context): PendingIntent =
        PendingIntent.getBroadcast(context, 0, Intent(context, WidgetTickReceiver::class.java).setAction(ACTION_TICK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    /** One inexact alarm for the next change (or none when no widget is placed). */
    private fun schedule(context: Context, atMillis: Long?) {
        val am = context.getSystemService(AlarmManager::class.java) ?: return
        val pi = tick(context)
        if (atMillis == null) { am.cancel(pi); return }
        am.setAndAllowWhileIdle(AlarmManager.RTC, atMillis, pi)
    }
}

/** The widgets' common provider: every update draws all of them from the one snapshot. */
abstract class HarangszoWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) = Widgets.refresh(context)
    override fun onAppWidgetOptionsChanged(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int, newOptions: Bundle) = Widgets.refresh(context)
    override fun onDeleted(context: Context, appWidgetIds: IntArray) = Widgets.refresh(context)
}

class NextMassWidget : HarangszoWidget()
class SavedWidget : HarangszoWidget()
class GospelWidget : HarangszoWidget()
class ConfessionWidget : HarangszoWidget()

/** The next-change alarm, and the clock, time zone or language changing: redraw. */
class WidgetTickReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            "io.github.szbaliint.harangszo.WIDGET_TICK", Intent.ACTION_TIME_CHANGED, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_LOCALE_CHANGED ->
                Widgets.refresh(context)
        }
    }
}
