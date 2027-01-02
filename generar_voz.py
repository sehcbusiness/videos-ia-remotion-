GUION = (
    "Abres la nevera por cuarta vez en diez minutos "
    "como si mágicamente hubiera aparecido comida nueva. "
    "Y al final te cuento por qué tu cerebro hace eso. "
    "No es hambre de verdad: cuando estás aburrido, cansado o buscando dopamina rápida, "
    "tu cerebro manda una señal falsa de ve a revisar esperando una recompensa fácil. "
    "Lo más loco es que el mismo circuito que te hace abrir la nevera sin hambre "
    "es el que te hace revisar notificaciones cada dos minutos. "
    "¿Eres del equipo reviso la nevera aunque no haya nada o del equipo miro el celular y cierro? "
    "Comenta uno o dos y sígueme para más."
)

# (id de escena, primeras palabras de la escena) — en orden
ESCENAS = [
    ("nevera", "Abres la nevera por cuarta"),
    ("cerebro", "No es hambre de verdad"),
    ("celular", "Lo más loco es que el mismo circuito"),
    ("cierre", "Eres del equipo reviso la nevera"),
]

# (nombre del cue, frase que lo dispara) — en el MISMO orden del guion
CUES = [
    ("cuarta_vez", "cuarta vez"),
    ("comida_nueva", "comida nueva"),
    ("cerebro_gancho", "tu cerebro hace eso"),
    ("dopamina", "dopamina rápida"),
    ("senal_falsa", "señal falsa"),
    ("circuito", "mismo circuito"),
    ("notificaciones", "revisar notificaciones"),
    ("equipo_nevera", "reviso la nevera"),
    ("equipo_celular", "miro el celular"),
    ("comenta", "Comenta uno o dos"),
    ("sigueme", "sígueme"),
]

CLAVES = {
    "nevera", "cuarta", "diez", "comida", "cerebro",
    "hambre", "aburrido", "cansado", "dopamina", "rápida",
    "señal", "falsa", "recompensa", "circuito",
    "notificaciones", "minutos", "equipo", "celular",
    "comenta", "sígueme",
}
