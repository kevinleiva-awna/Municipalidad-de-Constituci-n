<script setup>
import { computed, useId } from 'vue'

// El markup de "input con label, icono, hint y error" son ~20 líneas por campo.
// Register pasó de 4 a 8 campos y Perfil a 6: sin este componente el template se
// vuelve ilegible y la accesibilidad se copia mal (aria-describedby, role=alert).
const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  label: { type: String, required: true },
  type: { type: String, default: 'text' },
  error: { type: String, default: '' },
  hint: { type: String, default: '' },
  required: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  autocomplete: { type: String, default: '' },
  inputmode: { type: String, default: '' },
  maxlength: { type: [String, Number], default: null },
  // Lista de opciones -> renderiza un <select> en vez de <input>
  opciones: { type: Array, default: null },
  textoVacio: { type: String, default: 'Selecciona una opción' },
})

const emit = defineEmits(['update:modelValue', 'blur'])

// useId da un id estable entre servidor y cliente y evita colisiones cuando el mismo
// campo se usa dos veces en una página.
const uid = useId()
const idCampo = computed(() => `campo-${uid}`)
const idError = computed(() => `${idCampo.value}-error`)
const idHint = computed(() => `${idCampo.value}-hint`)

const describedBy = computed(() => {
  const ids = []
  if (props.error) ids.push(idError.value)
  else if (props.hint) ids.push(idHint.value)
  return ids.length ? ids.join(' ') : undefined
})

function onInput(e) {
  emit('update:modelValue', e.target.value)
}
</script>

<template>
  <div>
    <label :for="idCampo" class="block text-sm font-medium text-slate-700 mb-1.5">
      {{ label }}
      <span v-if="required" class="text-red-500" aria-hidden="true">*</span>
      <span v-else class="text-slate-400 font-normal">(opcional)</span>
    </label>

    <select
      v-if="opciones"
      :id="idCampo"
      :value="modelValue"
      :disabled="disabled"
      :required="required"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      class="input-base"
      :class="{ 'input-error': error, 'bg-slate-50 text-slate-500 cursor-not-allowed': disabled }"
      @change="onInput"
      @blur="emit('blur')"
    >
      <option value="">{{ textoVacio }}</option>
      <option v-for="op in opciones" :key="op" :value="op">{{ op }}</option>
    </select>

    <div v-else class="relative">
      <input
        :id="idCampo"
        :type="type"
        :value="modelValue"
        :placeholder="placeholder"
        :disabled="disabled"
        :required="required"
        :autocomplete="autocomplete || undefined"
        :inputmode="inputmode || undefined"
        :maxlength="maxlength || undefined"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        class="input-base"
        :class="{ 'input-error': error, 'bg-slate-50 text-slate-500 cursor-not-allowed': disabled, 'pr-11': $slots.sufijo }"
        @input="onInput"
        @blur="emit('blur')"
      />
      <div v-if="$slots.sufijo" class="absolute inset-y-0 right-0 flex items-center pr-2">
        <slot name="sufijo" />
      </div>
    </div>

    <p v-if="error" :id="idError" role="alert" class="mt-1.5 text-sm text-red-600">{{ error }}</p>
    <p v-else-if="hint" :id="idHint" class="mt-1.5 text-xs text-slate-500">{{ hint }}</p>
  </div>
</template>
